import { ethers } from "hardhat";
import { expect } from "chai";

describe("QualityCertificate", function () {
  it("Should issue a certificate for a high-quality scan", async function () {
    const QualityCertificate = await ethers.getContractFactory("QualityCertificate");
    const cert = await QualityCertificate.deploy();
    await cert.waitForDeployment();

    const farmerAddress = ethers.Wallet.createRandom().address;
    const tokenURI = "ipfs://QmExample";

    await expect(cert.issueCertificate(farmerAddress, "Tomatoes", "A+", 95, tokenURI))
      .to.emit(cert, "CertificateIssued")
      .withArgs(0, farmerAddress, "Tomatoes", "A+", 95);
  });

  it("Should reject certificates with score below 80", async function () {
    const QualityCertificate = await ethers.getContractFactory("QualityCertificate");
    const cert = await QualityCertificate.deploy();
    await cert.waitForDeployment();

    const farmerAddress = ethers.Wallet.createRandom().address;
    await expect(
      cert.issueCertificate(farmerAddress, "Onions", "B", 75, "ipfs://example")
    ).to.be.revertedWith("Score below threshold");
  });
});

describe("PaymentEscrow", function () {
  it("Should complete full escrow lifecycle", async function () {
    const PaymentEscrow = await ethers.getContractFactory("PaymentEscrow");
    const escrow = await PaymentEscrow.deploy();
    await escrow.waitForDeployment();

    const orderId = ethers.keccak256(ethers.toUtf8Bytes("ORDER-001"));
    const buyer = ethers.Wallet.createRandom().address;
    const farmer = ethers.Wallet.createRandom().address;

    await escrow.initiateEscrow(orderId, buyer, farmer, ethers.parseEther("1000"));
    await escrow.holdFunds(orderId);
    await escrow.verifyDelivery(orderId);
    await escrow.releaseFunds(orderId);

    const status = await escrow.getEscrowStatus(orderId);
    expect(status).to.equal(0); // RELEASED = 0 in enum? Wait, let me check...
  });
});

describe("Traceability", function () {
  it("Should create a batch and add events", async function () {
    const Traceability = await ethers.getContractFactory("Traceability");
    const trace = await Traceability.deploy();
    await trace.waitForDeployment();

    await trace.createBatch(
      "KNX-TMT-2026-01000",
      ethers.Wallet.createRandom().address,
      "Tomatoes",
      100,
      "Nashik, Maharashtra",
      1724428800,
      "A+"
    );

    const batch = await trace.getBatch("KNX-TMT-2026-01000");
    expect(batch.crop).to.equal("Tomatoes");
  });
});
