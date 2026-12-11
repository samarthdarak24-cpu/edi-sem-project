// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";

contract Traceability is Ownable {
    using Strings for uint256;

    struct Batch {
        bytes32 batchId;
        string batchCode;
        address farmer;
        string crop;
        uint256 quantity;
        string origin;
        uint256 harvestDate;
        string qualityGrade;
        bool verified;
        uint256 createdAt;
    }

    struct Event {
        bytes32 eventId;
        bytes32 batchId;
        string eventType;
        string description;
        string location;
        uint256 timestamp;
        address actor;
        string metadata;
    }

    mapping(bytes32 => Batch) public batches;
    mapping(bytes32 => Event[]) public batchEvents;
    mapping(string => bool) public usedBatchCodes;

    event BatchCreated(
        bytes32 indexed batchId,
        string batchCode,
        address indexed farmer,
        string crop,
        uint256 quantity
    );
    event EventAdded(
        bytes32 indexed eventId,
        bytes32 indexed batchId,
        string eventType,
        address actor,
        uint256 timestamp
    );
    event BatchVerified(bytes32 indexed batchId, bool verified);

    constructor() Ownable(msg.sender) {}

    function createBatch(
        string memory batchCode,
        address farmer,
        string memory crop,
        uint256 quantity,
        string memory origin,
        uint256 harvestDate,
        string memory qualityGrade
    ) external onlyOwner returns (bytes32) {
        require(!usedBatchCodes[batchCode], "Batch code already used");

        bytes32 batchId = keccak256(abi.encodePacked(batchCode, farmer, block.timestamp));
        batches[batchId] = Batch({
            batchId: batchId,
            batchCode: batchCode,
            farmer: farmer,
            crop: crop,
            quantity: quantity,
            origin: origin,
            harvestDate: harvestDate,
            qualityGrade: qualityGrade,
            verified: false,
            createdAt: block.timestamp
        });

        usedBatchCodes[batchCode] = true;

        _addEvent(batchId, "BATCH_CREATED", "Batch created on blockchain", origin, msg.sender, "");
        emit BatchCreated(batchId, batchCode, farmer, crop, quantity);
        return batchId;
    }

    function addEvent(
        bytes32 batchId,
        string memory eventType,
        string memory description,
        string memory location,
        string memory metadata
    ) external onlyOwner returns (bytes32) {
        require(batches[batchId].batchId != bytes32(0), "Batch not found");

        bytes32 eventId = keccak256(abi.encodePacked(batchId, eventType, block.timestamp));
        _addEvent(batchId, eventType, description, location, msg.sender, metadata);
        emit EventAdded(eventId, batchId, eventType, msg.sender, block.timestamp);
        return eventId;
    }

    function verifyBatch(bytes32 batchId) external onlyOwner {
        require(batches[batchId].batchId != bytes32(0), "Batch not found");
        batches[batchId].verified = true;
        emit BatchVerified(batchId, true);
    }

    function getBatch(string memory batchCode) external view returns (Batch memory) {
        for (uint256 i = 0; i < 10000; i++) {
            bytes32 candidate = bytes32(i);
            if (batches[candidate].batchCode == batchCode) {
                return batches[candidate];
            }
        }
        revert("Batch not found");
    }

    function getBatchEvents(bytes32 batchId) external view returns (Event[] memory) {
        return batchEvents[batchId];
    }

    function getFarmerBatches(address farmer) external view returns (Batch[] memory) {
        Batch[] memory result = new Batch[](100);
        uint256 count = 0;
        for (uint256 i = 0; i < 10000; i++) {
            bytes32 candidate = bytes32(i);
            if (batches[candidate].farmer == farmer && count < 100) {
                result[count] = batches[candidate];
                count++;
            }
        }
        return result;
    }

    function _addEvent(
        bytes32 batchId,
        string memory eventType,
        string memory description,
        string memory location,
        address actor,
        string memory metadata
    ) internal {
        bytes32 eventId = keccak256(abi.encodePacked(batchId, eventType, block.timestamp));
        batchEvents[batchId].push(Event({
            eventId: eventId,
            batchId: batchId,
            eventType: eventType,
            description: description,
            location: location,
            timestamp: block.timestamp,
            actor: actor,
            metadata: metadata
        }));
    }
}
