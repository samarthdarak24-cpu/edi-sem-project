import { ethers } from "hardhat";

async function main() {
  console.log("Deploying KisanNexus Smart Contracts...\n");

  const [deployer] = await ethers.getSigners();
  console.log("Deploying with account:", deployer.address);
  console.log("Account balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "ETH\n");

  // Deploy QualityCertificate
  const QualityCertificate = await ethers.getContractFactory("QualityCertificate");
  const qualityCert = await QualityCertificate.deploy();
  await qualityCert.waitForDeployment();
  console.log("QualityCertificate deployed to:", await qualityCert.getAddress());

  // Deploy PaymentEscrow
  const PaymentEscrow = await ethers.getContractFactory("PaymentEscrow");
  const paymentEscrow = await PaymentEscrow.deploy();
  await paymentEscrow.waitForDeployment();
  console.log("PaymentEscrow deployed to:", await paymentEscrow.getAddress());

  // Deploy Traceability
  const Traceability = await ethers.getContractFactory("Traceability");
  const traceability = await Traceability.deploy();
  await traceability.waitForDeployment();
  console.log("Traceability deployed to:", await traceability.getAddress());

  console.log("\n=== Deployment Summary ===");
  console.log("QualityCertificate:", await qualityCert.getAddress());
  console.log("PaymentEscrow:", await paymentEscrow.getAddress());
  console.log("Traceability:", await traceability.getAddress());

  // Save deployment info
  const deploymentInfo = {
    network: (await ethers.provider.getNetwork()).name,
    deployer: deployer.address,
    contracts: {
      QualityCertificate: await qualityCert.getAddress(),
      PaymentEscrow: await paymentEscrow.getAddress(),
      Traceability: await traceability.getAddress(),
    },
    deployedAt: new Date().toISOString(),
  };

  const fs = require("fs");
  fs.writeFileSync("./deployments.json", JSON.stringify(deploymentInfo, null, 2));
  console.log("\nDeployment info saved to deployments.json");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
