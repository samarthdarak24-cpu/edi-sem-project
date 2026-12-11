"""Train ResNet-50 (ImageNet weights) on the SYNTHETIC quality dataset (Q-02).

Transfer learning: the convolutional backbone is frozen except `layer4`, and a
fresh 4-way head is trained. That is the standard fine-tune and it is fast
enough to run on CPU.

Outputs
  models/quality_resnet50.pt        state dict + class order
  reports/metrics/quality.json      test accuracy, per-class report, confusion matrix

Every number written here comes from the run below. `data_source` is SYNTHETIC:
these images were generated from the documented rule in build_quality_data.py,
so the accuracy says nothing about real farmer photographs.
"""
import json
from pathlib import Path

import torch
import torch.nn as nn
from PIL import Image
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms
from torchvision.models import ResNet50_Weights, resnet50

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "quality"
METRICS = ROOT / "reports" / "metrics"
MODELS = ROOT / "models"

CLASSES = ["A+", "A", "B", "C"]
SIZE = 160
BATCH = 32
EPOCHS = 6
SEED = 20261129


class ProduceImages(Dataset):
    def __init__(self, split: str, train: bool):
        self.items: list[tuple[Path, int]] = []
        for idx, grade in enumerate(CLASSES):
            folder = DATA / split / grade
            if not folder.exists():
                continue
            for path in sorted(folder.glob("*.png")):
                self.items.append((path, idx))
        self.transform = transforms.Compose(
            [
                transforms.Resize((SIZE, SIZE)),
                transforms.RandomHorizontalFlip() if train else transforms.Lambda(lambda x: x),
                transforms.RandomRotation(12) if train else transforms.Lambda(lambda x: x),
                transforms.ColorJitter(brightness=0.15, contrast=0.15) if train else transforms.Lambda(lambda x: x),
                transforms.ToTensor(),
                transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
            ]
        )

    def __len__(self) -> int:
        return len(self.items)

    def __getitem__(self, index: int):
        path, label = self.items[index]
        return self.transform(Image.open(path).convert("RGB")), label


def build_model() -> nn.Module:
    model = resnet50(weights=ResNet50_Weights.IMAGENET1K_V2)
    for param in model.parameters():
        param.requires_grad = False
    for param in model.layer4.parameters():
        param.requires_grad = True
    model.fc = nn.Linear(model.fc.in_features, len(CLASSES))
    return model


def evaluate(model: nn.Module, loader: DataLoader) -> tuple[float, list[list[int]]]:
    model.eval()
    correct = total = 0
    confusion = [[0] * len(CLASSES) for _ in CLASSES]
    with torch.no_grad():
        for images, labels in loader:
            preds = model(images).argmax(dim=1)
            for truth, pred in zip(labels.tolist(), preds.tolist()):
                confusion[truth][pred] += 1
                correct += int(truth == pred)
                total += 1
    return (correct / total if total else 0.0), confusion


def main() -> None:
    torch.manual_seed(SEED)
    METRICS.mkdir(parents=True, exist_ok=True)
    MODELS.mkdir(parents=True, exist_ok=True)

    train_ds, val_ds, test_ds = ProduceImages("train", True), ProduceImages("val", False), ProduceImages("test", False)
    if not len(train_ds) or not len(test_ds):
        METRICS.joinpath("quality.json").write_text(
            json.dumps({"status": "NOT_TRAINED", "reason": "dataset missing; run build_quality_data.py"}, indent=2)
        )
        print("dataset missing")
        return

    train_loader = DataLoader(train_ds, batch_size=BATCH, shuffle=True, num_workers=0)
    val_loader = DataLoader(val_ds, batch_size=BATCH, num_workers=0)
    test_loader = DataLoader(test_ds, batch_size=BATCH, num_workers=0)

    model = build_model()
    optimizer = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=1e-3)
    loss_fn = nn.CrossEntropyLoss()

    history = []
    best_acc, best_state = 0.0, None
    for epoch in range(1, EPOCHS + 1):
        model.train()
        running = 0.0
        for images, labels in train_loader:
            optimizer.zero_grad()
            loss = loss_fn(model(images), labels)
            loss.backward()
            optimizer.step()
            running += float(loss) * len(images)
        train_loss = running / len(train_ds)
        val_acc, _ = evaluate(model, val_loader)
        history.append({"epoch": epoch, "train_loss": round(train_loss, 4), "val_accuracy": round(val_acc * 100, 2)})
        print(f"epoch {epoch}/{EPOCHS} loss {train_loss:.4f} val_acc {val_acc * 100:.2f}%")
        if val_acc >= best_acc:
            best_acc = val_acc
            best_state = {k: v.detach().clone() for k, v in model.state_dict().items()}

    if best_state is not None:
        model.load_state_dict(best_state)
    test_acc, confusion = evaluate(model, test_loader)

    # Per-class precision/recall from the confusion matrix (no sklearn needed).
    per_class = {}
    for i, grade in enumerate(CLASSES):
        tp = confusion[i][i]
        fp = sum(confusion[r][i] for r in range(len(CLASSES)) if r != i)
        fn = sum(confusion[i][c] for c in range(len(CLASSES)) if c != i)
        per_class[grade] = {
            "precision": round(tp / (tp + fp), 3) if tp + fp else 0.0,
            "recall": round(tp / (tp + fn), 3) if tp + fn else 0.0,
            "support": sum(confusion[i]),
        }

    torch.save({"state_dict": model.state_dict(), "classes": CLASSES, "size": SIZE}, MODELS / "quality_resnet50.pt")

    payload = {
        "data_source": "SYNTHETIC",
        "model": "resnet50(ImageNet IMAGENET1K_V2), layer4+fc fine-tuned",
        "classes": CLASSES,
        "image_size": SIZE,
        "epochs": EPOCHS,
        "train_images": len(train_ds),
        "val_images": len(val_ds),
        "test_images": len(test_ds),
        "best_val_accuracy": round(best_acc * 100, 2),
        "test_accuracy": round(test_acc * 100, 2),
        "per_class": per_class,
        "confusion_matrix": confusion,
        "confusion_matrix_labels": CLASSES,
        "history": history,
        "labelling_rule": "A+ no blemish/uniform; A 1-2; B 3-5; C 6+ or overripe",
        "caveat": (
            "Images are procedurally generated from the labelling rule, so colour and "
            "blemish count are the only discriminative cues. Accuracy on these images "
            "does NOT transfer to real farmer photographs; a real dataset is required "
            "before any field claim."
        ),
    }
    (METRICS / "quality.json").write_text(json.dumps(payload, indent=2))
    print(f"quality.json written (SYNTHETIC): test accuracy {test_acc * 100:.2f}%")


if __name__ == "__main__":
    main()
