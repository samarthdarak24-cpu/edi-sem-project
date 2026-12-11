import matplotlib.pyplot as plt
import matplotlib.patches as patches
from matplotlib.patches import FancyBboxPatch, Circle
import numpy as np

def create_slide():
    # Set Windows native font for crisp rendering
    plt.rcParams['font.family'] = 'Segoe UI'
    
    # 16:9 Aspect Ratio (1920x1080 at 120 DPI -> 16 x 9 inches)
    fig, ax = plt.subplots(figsize=(16, 9), dpi=120)
    fig.patch.set_facecolor('#FFFFFF')
    ax.set_facecolor('#FFFFFF')
    ax.set_xlim(0, 1600)
    ax.set_ylim(0, 900)
    ax.axis('off')

    # ------------------ 1. HEADER ------------------
    # FarmLink Logo Badge (Top-Left)
    badge = FancyBboxPatch((40, 810), 160, 60, boxstyle="round,pad=0.2,rounding_size=30",
                           ec="#000000", fc="#FFFFFF", lw=2)
    ax.add_patch(badge)
    ax.text(120, 840, "🌾 FarmLink", fontsize=15, fontweight='bold', color='#111827',
            ha='center', va='center')

    # Center Title
    ax.text(800, 855, "TECHNICAL APPROACH", fontsize=24, fontweight='heavy',
            color='#000000', ha='center', va='center')
    ax.text(800, 825, "Ministry of Consumer Affairs, Food & Public Distribution (DoCA) | Agriculture & FoodTech",
            fontsize=10.5, fontweight='bold', color='#374151', ha='center', va='center')
    
    # Sub-tag pill
    tag_bg = FancyBboxPatch((480, 792), 640, 22, boxstyle="round,pad=0.1,rounding_size=6",
                            ec="#93C5FD", fc="#EFF6FF", lw=1)
    ax.add_patch(tag_bg)
    ax.text(800, 803, "Solution: Eliminating Middlemen • Direct Marketplace • AI Demand Forecasting & Route Optimization",
            fontsize=8.5, fontweight='bold', color='#1D4ED8', ha='center', va='center')

    # Top-Right SIH Logo Area
    ax.text(1470, 850, "SMART INDIA\nHACKATHON", fontsize=12, fontweight='heavy',
            color='#0F172A', ha='right', va='center', linespacing=1.1)
    ax.text(1470, 822, "2025", fontsize=15, fontweight='heavy', color='#2563EB', ha='right', va='center')
    # Bulb icon simulation
    bulb = Circle((1515, 836), 18, fc='#F59E0B', ec='#B45309', lw=1.5)
    ax.add_patch(bulb)
    ax.text(1515, 836, "SIH", fontsize=11, fontweight='bold', color='#FFFFFF', ha='center', va='center')

    # ------------------ 2. LEFT SIDEBAR ------------------
    # Vertical Divider Line
    ax.plot([340, 340], [50, 775], color='#000000', lw=2)

    ax.text(45, 755, "Techstack Used:", fontsize=15, fontweight='bold', color='#1D4ED8')
    
    techs = [
        ("1.", "React 19 & TypeScript (PWA)"),
        ("2.", "Python (FastAPI) & Node.js"),
        ("3.", "AI Demand Forecasting (LSTM)"),
        ("4.", "VRP Route Optimizer Engine"),
        ("5.", "Computer Vision (ResNet)"),
        ("6.", "Whisper Voice AI (Saathi)"),
        ("7.", "Solidity Escrow (Polygon PoS)"),
        ("8.", "IPFS & PostgreSQL"),
    ]
    y_pos = 715
    for num, txt in techs:
        ax.text(45, y_pos, f"{num} ", fontsize=11, fontweight='bold', color='#2563EB')
        ax.text(65, y_pos, txt, fontsize=11, fontweight='semibold', color='#1F2937')
        y_pos -= 34

    # Tech Badges
    pills = ["[React 19]", "[FastAPI]", "[Polygon]", "[Solidity]"]
    pill_x = [45, 175, 45, 175]
    pill_y = [410, 410, 370, 370]
    for px, py, text in zip(pill_x, pill_y, pills):
        p_patch = FancyBboxPatch((px, py), 115, 28, boxstyle="round,pad=0.1,rounding_size=6",
                                 ec="#CBD5E1", fc="#F8FAFC", lw=1.2)
        ax.add_patch(p_patch)
        ax.text(px + 57, py + 14, text, fontsize=9.5, fontweight='bold', color='#334155',
                ha='center', va='center')

    # Prototype Links
    ax.plot([45, 310], [335, 335], color='#CBD5E1', lw=1.5, linestyle='--')
    ax.text(45, 310, "Prototype:", fontsize=11, fontweight='bold', color='#000000')
    ax.text(45, 290, "Link: FarmLink Live WebApp", fontsize=10.5, fontweight='bold',
            color='#2563EB', style='italic')

    ax.text(45, 245, "Prototype Video Link:", fontsize=11, fontweight='bold', color='#000000')
    ax.text(45, 225, "YouTube Demo Video", fontsize=10.5, fontweight='bold', color='#DC2626')

    # ------------------ 3. MAIN FLOWCHART (Right) ------------------

    # --- ROW 1 (y: 640 - 750) ---
    # Box 1: Farmer/User Input
    b1 = FancyBboxPatch((370, 640), 220, 115, boxstyle="round,pad=0.2,rounding_size=10",
                        ec="#000000", fc="#F8FAFC", lw=2)
    ax.add_patch(b1)
    ax.text(480, 725, "User / Farmer Input", fontsize=11.5, fontweight='bold', color='#000000', ha='center')
    ax.text(480, 680, "• Vernacular Voice Query\n• Smartphone Produce Photo\n• Buyer Bulk Demand",
            fontsize=9.5, color='#4B5563', ha='center', va='center', linespacing=1.4)

    # Arrow 1 -> 2
    ax.annotate("", xy=(660, 695), xytext=(590, 695),
                arrowprops=dict(arrowstyle="-|>", lw=2, color="#000000", mutation_scale=15))
    ax.text(625, 712, "Audio / GPS", fontsize=8.5, fontweight='bold', color='#475569', ha='center')

    # Box 2: Saathi Voice Gateway
    b2 = FancyBboxPatch((660, 640), 300, 115, boxstyle="round,pad=0.2,rounding_size=10",
                        ec="#000000", fc="#FFFFFF", lw=2)
    ax.add_patch(b2)
    ax.text(810, 725, "Saathi Voice Gateway", fontsize=11.5, fontweight='bold', color='#000000', ha='center')
    ax.text(810, 680, "WebSocket streaming with Opus codec,\nmulti-dialect parsing & instant function\ncalling for direct order matching.",
            fontsize=9.5, color='#4B5563', ha='center', va='center', linespacing=1.35)

    # Arrow 2 -> Feedback Loop
    ax.annotate("", xy=(1040, 695), xytext=(960, 695),
                arrowprops=dict(arrowstyle="-|>", lw=2, color="#000000", mutation_scale=15))
    ax.text(1000, 712, "Sync", fontsize=8.5, fontweight='bold', color='#475569', ha='center')

    # Box: Continuous Feedback Loop
    fb = FancyBboxPatch((1040, 640), 480, 115, boxstyle="round,pad=0.2,rounding_size=10",
                        ec="#000000", fc="#F8FAFC", lw=2)
    ax.add_patch(fb)
    ax.text(1280, 725, "Continuous Feedback Loop", fontsize=11.5, fontweight='bold', color='#000000', ha='center')
    
    fb_pills = [("DoCA Retail Index", 1060, 685), ("Buyer Reviews", 1290, 685),
                ("Automated Retraining", 1060, 652), ("Zero-Downtime Deploy", 1290, 652)]
    for ftxt, fx, fy in fb_pills:
        fbp = FancyBboxPatch((fx, fy), 210, 24, boxstyle="round,pad=0.1,rounding_size=12",
                             ec="#CBD5E1", fc="#E2E8F0", lw=1)
        ax.add_patch(fbp)
        ax.text(fx + 105, fy + 12, ftxt, fontsize=8.5, fontweight='bold', color='#1E293B',
                ha='center', va='center')

    # --- ROW 2 (y: 390 - 580) ---
    # Down arrow from Gateway to AI Core
    ax.annotate("", xy=(520, 580), xytext=(520, 640),
                arrowprops=dict(arrowstyle="-|>", lw=2, color="#000000", mutation_scale=15))
    ax.text(555, 610, "Produce Data", fontsize=8.5, fontweight='bold', color='#475569', ha='center')

    # AI Intelligence Core
    ai_box = FancyBboxPatch((370, 390), 380, 185, boxstyle="round,pad=0.2,rounding_size=12",
                            ec="#2563EB", fc="#EFF6FF", lw=2.5)
    ax.add_patch(ai_box)
    ax.text(560, 545, "AI & Quality Intelligence Core", fontsize=13, fontweight='heavy',
            color='#1D4ED8', ha='center')
    ax.text(390, 500, "• 14-30 Day Demand Forecast (LSTM)", fontsize=10.5, fontweight='bold', color='#1E40AF')
    ax.text(390, 480, "   Ingests DoCA trends + Agmarknet historical volumes", fontsize=8.5, color='#3B82F6')
    ax.text(390, 445, "• Fair Price Corridor Engine", fontsize=10.5, fontweight='bold', color='#1E40AF')
    ax.text(390, 425, "   Real-time fair floor calculation protecting farmers", fontsize=8.5, color='#3B82F6')
    ax.text(390, 395, "• CV Quality Grading: Defect & Grade A/B/C", fontsize=10.5, fontweight='bold', color='#1E40AF')

    # Decision Arrows
    ax.annotate("", xy=(840, 515), xytext=(750, 515),
                arrowprops=dict(arrowstyle="-|>", lw=2, color="#16A34A", mutation_scale=15))
    ax.annotate("", xy=(840, 440), xytext=(750, 440),
                arrowprops=dict(arrowstyle="-|>", lw=2, color="#DC2626", mutation_scale=15))

    # Decision Badges
    d_ok = FancyBboxPatch((840, 500), 120, 32, boxstyle="round,pad=0.1,rounding_size=6",
                          ec="#16A34A", fc="#DCFCE7", lw=1.5)
    ax.add_patch(d_ok)
    ax.text(900, 516, "Grade A / B", fontsize=10, fontweight='bold', color='#15803D', ha='center', va='center')

    d_bad = FancyBboxPatch((840, 425), 120, 32, boxstyle="round,pad=0.1,rounding_size=6",
                           ec="#DC2626", fc="#FEE2E2", lw=1.5)
    ax.add_patch(d_bad)
    ax.text(900, 441, "Defective", fontsize=10, fontweight='bold', color='#B91C1C', ha='center', va='center')

    # Logistics Box
    log_box = FancyBboxPatch((1040, 390), 480, 185, boxstyle="round,pad=0.2,rounding_size=12",
                             ec="#9333EA", fc="#FAF5FF", lw=2)
    ax.add_patch(log_box)
    ax.text(1280, 545, "Smart Logistics & Route Optimization", fontsize=13, fontweight='heavy',
            color='#7E22CE', ha='center')
    ax.text(1280, 505, "Capacitated Vehicle Routing Problem (CVRP) Engine", fontsize=10.5, fontweight='bold',
            color='#581C87', ha='center')
    ax.text(1280, 460, "• Clusters multi-farmer pickups at regional FPO aggregation hubs\n• Dynamic multi-stop routing cuts transport costs by 30%\n• Real-time GPS location tracking & cold-chain status monitoring",
            fontsize=9.5, color='#4B5563', ha='center', va='center', linespacing=1.5)

    # Down arrow to Blockchain
    ax.annotate("", xy=(1280, 310), xytext=(1280, 390),
                arrowprops=dict(arrowstyle="-|>", lw=2, color="#000000", mutation_scale=15))

    # --- ROW 3: BLOCKCHAIN & SETTLEMENT (y: 110 - 290) ---
    # Box 1: Polygon Smart Escrow
    b_escrow = FancyBboxPatch((370, 110), 340, 175, boxstyle="round,pad=0.2,rounding_size=10",
                              ec="#059669", fc="#F0FDF4", lw=2)
    ax.add_patch(b_escrow)
    ax.text(540, 255, "Polygon Smart Escrow", fontsize=12, fontweight='bold', color='#047857', ha='center')
    ax.text(540, 195, "Buyer funds are locked in\nPaymentEscrow.sol on order creation.\nEliminates default risk & 45-day\ncredit cycles by middleman cartels.",
            fontsize=9.5, color='#374151', ha='center', va='center', linespacing=1.4)

    # Arrow Escrow -> IPFS
    ax.annotate("", xy=(770, 197), xytext=(710, 197),
                arrowprops=dict(arrowstyle="-|>", lw=2, color="#000000", mutation_scale=15))

    # Box 2: IPFS Batch Traceability
    b_ipfs = FancyBboxPatch((770, 110), 350, 175, boxstyle="round,pad=0.2,rounding_size=10",
                            ec="#0284C7", fc="#F0F9FF", lw=2)
    ax.add_patch(b_ipfs)
    ax.text(945, 255, "IPFS Batch Traceability", fontsize=12, fontweight='bold', color='#0369A1', ha='center')
    ax.text(945, 195, "Cryptographic QR Code minted\nwith farm GPS origin, harvest time,\nand CV quality score. Ensures complete\nfarm-to-consumer food safety.",
            fontsize=9.5, color='#374151', ha='center', va='center', linespacing=1.4)

    # Arrow IPFS -> Delivery
    ax.annotate("", xy=(1180, 197), xytext=(1120, 197),
                arrowprops=dict(arrowstyle="-|>", lw=2, color="#000000", mutation_scale=15))

    # Box 3: Instant Delivery Settlement
    b_settle = FancyBboxPatch((1180, 110), 340, 175, boxstyle="round,pad=0.2,rounding_size=10",
                              ec="#EA580C", fc="#FFF7ED", lw=2)
    ax.add_patch(b_settle)
    ax.text(1350, 255, "Instant Delivery Settlement", fontsize=12, fontweight='bold', color='#C2410C', ha='center')
    ax.text(1350, 195, "Consumer/Buyer delivery QR scan\ntriggers automated smart contract\nsettlement directly into the\nfarmer's UPI / bank account.",
            fontsize=9.5, color='#374151', ha='center', va='center', linespacing=1.4)

    # ------------------ 4. FOOTER ------------------
    footer = patches.Rectangle((0, 0), 1600, 48, fc='#0284C7', ec='none')
    ax.add_patch(footer)
    ax.text(800, 24, "@SIH Idea submission - Template", fontsize=12, fontweight='bold',
            color='#FFFFFF', ha='center', va='center')
    ax.text(1540, 24, "Slide 3", fontsize=12, fontweight='bold', color='#FFFFFF',
            ha='right', va='center')

    # Save High-Resolution Image
    out_path = "c:\\Users\\darak\\Downloads\\farmlink\\sih_technical_approach_final.png"
    plt.tight_layout()
    plt.savefig(out_path, dpi=120, facecolor='#FFFFFF', edgecolor='none', bbox_inches='tight', pad_inches=0)
    plt.close()
    print(f"Successfully generated: {out_path}")

if __name__ == "__main__":
    create_slide()
