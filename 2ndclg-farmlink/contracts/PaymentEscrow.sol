// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Strings.sol";

contract PaymentEscrow is Ownable {
    using Strings for uint256;

    enum EscrowStatus {
        INITIATED,
        HELD,
        DELIVERY_VERIFIED,
        RELEASED,
        REFUNDED,
        DISPUTED
    }

    struct EscrowTransaction {
        bytes32 orderId;
        address buyer;
        address farmer;
        uint256 amount;
        EscrowStatus status;
        uint256 initiatedAt;
        uint256 heldAt;
        uint256 deliveryVerifiedAt;
        uint256 releasedAt;
        uint256 refundedAt;
        string refundReason;
        bool buyerConfirmed;
        bool farmerConfirmed;
    }

    mapping(bytes32 => EscrowTransaction) public escrows;
    mapping(bytes32 => AuditLog[]) public auditLogs;

    struct AuditLog {
        uint256 timestamp;
        address actor;
        string action;
        string details;
    }

    event EscrowInitiated(bytes32 indexed orderId, address indexed buyer, address indexed farmer, uint256 amount);
    event FundsHeld(bytes32 indexed orderId, uint256 timestamp);
    event DeliveryVerified(bytes32 indexed orderId, uint256 timestamp);
    event FundsReleased(bytes32 indexed orderId, uint256 amount, uint256 timestamp);
    event FundsRefunded(bytes32 indexed orderId, string reason, uint256 timestamp);
    event DisputeRaised(bytes32 indexed orderId, string reason, uint256 timestamp);

    constructor() Ownable(msg.sender) {}

    function initiateEscrow(
        bytes32 orderId,
        address buyer,
        address farmer,
        uint256 amount
    ) external onlyOwner returns (EscrowTransaction memory) {
        require(escrows[orderId].status == EscrowStatus.INITIATED, "Escrow already initiated");

        escrows[orderId] = EscrowTransaction({
            orderId: orderId,
            buyer: buyer,
            farmer: farmer,
            amount: amount,
            status: EscrowStatus.INITIATED,
            initiatedAt: block.timestamp,
            heldAt: 0,
            deliveryVerifiedAt: 0,
            releasedAt: 0,
            refundedAt: 0,
            refundReason: "",
            buyerConfirmed: false,
            farmerConfirmed: false
        });

        _addAuditLog(orderId, msg.sender, "ESCROW_INITIATED", "Escrow initiated for order");
        emit EscrowInitiated(orderId, buyer, farmer, amount);
        return escrows[orderId];
    }

    function holdFunds(bytes32 orderId) external onlyOwner {
        EscrowTransaction storage escrow = escrows[orderId];
        require(escrow.status == EscrowStatus.INITIATED, "Invalid status for hold");

        escrow.status = EscrowStatus.HELD;
        escrow.heldAt = block.timestamp;

        _addAuditLog(orderId, msg.sender, "FUNDS_HELD", "Funds held in escrow");
        emit FundsHeld(orderId, block.timestamp);
    }

    function verifyDelivery(bytes32 orderId) external {
        EscrowTransaction storage escrow = escrows[orderId];
        require(escrow.status == EscrowStatus.HELD, "Invalid status for delivery verification");
        require(msg.sender == escrow.buyer || msg.sender == owner(), "Not authorized");

        escrow.status = EscrowStatus.DELIVERY_VERIFIED;
        escrow.deliveryVerifiedAt = block.timestamp;
        escrow.buyerConfirmed = true;

        _addAuditLog(orderId, msg.sender, "DELIVERY_VERIFIED", "Buyer confirmed delivery receipt");
        emit DeliveryVerified(orderId, block.timestamp);
    }

    function releaseFunds(bytes32 orderId) external onlyOwner {
        EscrowTransaction storage escrow = escrows[orderId];
        require(escrow.status == EscrowStatus.DELIVERY_VERIFIED, "Invalid status for release");

        escrow.status = EscrowStatus.RELEASED;
        escrow.releasedAt = block.timestamp;

        _addAuditLog(orderId, msg.sender, "FUNDS_RELEASED", "Funds released to farmer");
        emit FundsReleased(orderId, escrow.amount, block.timestamp);
    }

    function refundFunds(bytes32 orderId, string memory reason) external onlyOwner {
        EscrowTransaction storage escrow = escrows[orderId];
        require(escrow.status == EscrowStatus.HELD || escrow.status == EscrowStatus.DISPUTED, "Invalid status for refund");

        escrow.status = EscrowStatus.REFUNDED;
        escrow.refundedAt = block.timestamp;
        escrow.refundReason = reason;

        _addAuditLog(orderId, msg.sender, "FUNDS_REFUNDED", "Refunded: " + reason);
        emit FundsRefunded(orderId, reason, block.timestamp);
    }

    function raiseDispute(bytes32 orderId, string memory reason) external {
        EscrowTransaction storage escrow = escrows[orderId];
        require(
            escrow.status == EscrowStatus.HELD || escrow.status == EscrowStatus.DELIVERY_VERIFIED,
            "Invalid status for dispute"
        );
        require(msg.sender == escrow.buyer || msg.sender == escrow.farmer || msg.sender == owner(), "Not authorized");

        escrow.status = EscrowStatus.DISPUTED;

        _addAuditLog(orderId, msg.sender, "DISPUTE_RAISED", reason);
        emit DisputeRaised(orderId, reason, block.timestamp);
    }

    function getEscrowStatus(bytes32 orderId) external view returns (EscrowStatus) {
        return escrows[orderId].status;
    }

    function getAuditLogs(bytes32 orderId) external view returns (AuditLog[] memory) {
        return auditLogs[orderId];
    }

    function _addAuditLog(bytes32 orderId, address actor, string memory action, string memory details) internal {
        auditLogs[orderId].push(AuditLog({
            timestamp: block.timestamp,
            actor: actor,
            action: action,
            details: details
        }));
    }
}
