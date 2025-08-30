# 🌍 TerraTango: Blockchain for Rewilding Transparency

Welcome to TerraTango, a decentralized platform built on the Stacks blockchain that provides immutable record-keeping for rewilding projects. Rewilding initiatives—such as habitat restoration, species reintroduction, and ecosystem recovery—often face challenges with transparency, verifiable progress tracking, and securing ongoing funding due to unverifiable claims. TerraTango solves this by leveraging blockchain to create tamper-proof records of project metrics, enabling donors, governments, and NGOs to verify success milestones and release funds accordingly.

## ✨ Features

📋 Register and manage rewilding projects with immutable details  
📈 Track verifiable success metrics (e.g., tree planting counts, biodiversity scores)  
💰 Secure funding releases tied to verified milestones  
🔍 Independent verification through oracles and community audits  
🗳️ Governance for project approvals and disputes  
📊 Generate transparent reports for stakeholders  
🔒 Prevent fraudulent claims with unique project IDs  

## 🛠 How It Works

**For Project Managers**  
- Register a rewilding project with details (location, goals, timeline).  
- Submit success metrics (e.g., number of trees planted, species population growth) via oracles or IoT devices.  
- Request milestone-based funding releases upon verification.  

**For Funders and Auditors**  
- Use `get-project-details` to view project data and metrics.  
- Call `verify-milestone` to confirm reported progress.  
- Vote on project approvals or disputes via governance contract.  

**For Oracles**  
- Submit real-world data (e.g., satellite imagery, sensor data) to validate metrics.  
- Ensure data integrity with cryptographic signatures.  

This ensures immutable, transparent records for rewilding success, fostering trust and enabling continuous funding.

## 📁 Smart Contracts

Below are the 8 Clarity smart contracts that power TerraTango:

1. **project-registry.clar**  
   - Registers rewilding projects with unique IDs, storing details like location, goals, and manager.  
   - Prevents duplicate registrations.  

2. **metric-tracker.clar**  
   - Records success metrics (e.g., trees planted, species counts) submitted by project managers.  
   - Links metrics to project IDs.  

3. **oracle-integration.clar**  
   - Allows trusted oracles to submit real-world data (e.g., satellite imagery, IoT sensor data).  
   - Validates data with cryptographic signatures.  

4. **milestone-verifier.clar**  
   - Verifies submitted metrics against oracle data to confirm milestones.  
   - Emits events for successful verifications.  

5. **funding-manager.clar**  
   - Locks funds in escrow and releases them upon milestone verification.  
   - Supports multiple funders per project.  

6. **governance-voting.clar**  
   - Enables community voting for project approvals, disputes, or oracle additions.  
   - Uses weighted voting based on stakeholder tokens.  

7. **report-generator.clar**  
   - Generates transparent reports of project progress and funding status.  
   - Accessible to all stakeholders.  

8. **auth-manager.clar**  
   - Manages roles (project managers, oracles, funders) and permissions.  
   - Ensures only authorized users can perform actions.  

## 🚀 Getting Started

1. **Deploy Contracts**: Deploy the Clarity contracts on the Stacks blockchain using the Stacks CLI.  
2. **Register a Project**: Call `register-project` with your project’s title, description, and location.  
3. **Submit Metrics**: Use `metric-tracker` to log progress, validated by `oracle-integration`.  
4. **Verify and Fund**: Funders verify milestones via `milestone-verifier` and release funds through `funding-manager`.  
5. **Audit and Vote**: Use `governance-voting` for community oversight and `report-generator` for transparency.  

## 📜 License

MIT License - Free to use, modify, and distribute.
