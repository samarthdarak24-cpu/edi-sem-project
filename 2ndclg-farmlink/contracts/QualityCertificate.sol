// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Strings.sol";

contract QualityCertificate is ERC721, ERC721URIStorage, Ownable {
    using Strings for uint256;

    uint256 private _nextTokenId;
    uint256 public constant CERTIFICATE_FEE = 0.01 ether;

    struct Certificate {
        uint256 tokenId;
        address farmer;
        string crop;
        string grade;
        uint256 score;
        uint256 issuedAt;
        bool revoked;
    }

    mapping(uint256 => Certificate) public certificates;
    mapping(string => bool) public usedCertificateIds;

    event CertificateIssued(
        uint256 indexed tokenId,
        address indexed farmer,
        string crop,
        string grade,
        uint256 score
    );
    event CertificateRevoked(uint256 indexed tokenId, string reason);

    constructor() ERC721("KisanNexus Certificate", "KNXCERT") Ownable(msg.sender) {}

    function issueCertificate(
        address farmer,
        string memory crop,
        string memory grade,
        uint256 score,
        string memory tokenURI
    ) external payable returns (uint256) {
        require(msg.value >= CERTIFICATE_FEE, "Insufficient fee");
        require(score >= 80, "Score below threshold");

        uint256 tokenId = _nextTokenId++;
        _safeMint(farmer, tokenId);
        _setTokenURI(tokenId, tokenURI);

        certificates[tokenId] = Certificate({
            tokenId: tokenId,
            farmer: farmer,
            crop: crop,
            grade: grade,
            score: score,
            issuedAt: block.timestamp,
            revoked: false
        });

        emit CertificateIssued(tokenId, farmer, crop, grade, score);
        return tokenId;
    }

    function revokeCertificate(uint256 tokenId, string memory reason) external onlyOwner {
        require(_exists(tokenId), "Certificate does not exist");
        require(!certificates[tokenId].revoked, "Already revoked");

        certificates[tokenId].revoked = true;
        emit CertificateRevoked(tokenId, reason);
    }

    function verifyCertificate(uint256 tokenId) external view returns (bool, address, string memory, string memory, uint256) {
        Certificate memory cert = certificates[tokenId];
        return (!cert.revoked, cert.farmer, cert.crop, cert.grade, cert.score);
    }

    function getCertificate(uint256 tokenId) external view returns (Certificate memory) {
        return certificates[tokenId];
    }

    function withdrawFees() external onlyOwner {
        payable(owner()).transfer(address(this).balance);
    }

    function _update(address to, uint256 tokenId, address auth) internal override(ERC721) returns (address) {
        return super._update(to, tokenId, auth);
    }

    function _burn(uint256 tokenId) internal override(ERC721, ERC721URIStorage) {
        super._burn(tokenId);
    }

    function tokenURI(uint256 tokenId) public view override(ERC721, ERC721URIStorage) returns (string memory) {
        return super.tokenURI(tokenId);
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, ERC721URIStorage) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
