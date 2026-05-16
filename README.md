# 22MIP10035 - Campus Hiring Evaluation

This repository contains my submission for the Backend Track of the campus hiring evaluation.

## Deliverables

- `logging_middleware/`: The custom logging middleware as requested, integrated into all the services.
- `vehicle_scheduling/`: Contains the solution and output screenshots for the Vehicle Maintenance Scheduler problem.
- `notification_app_be/`: Contains the Priority Inbox implementation for Stage 6 of the Campus Notifications problem, along with code/output screenshots.
- `notification_system_design.md`: Contains the system design and analytical responses for Stages 1 through 5.

## How to run

1. Install dependencies:
   ```bash
   npm install
   ```

2. Environment Variables:
   Create a `.env` file from `.env.example` and add your required configuration details (such as your Evaluation Auth Token).

3. To run the Vehicle Maintenance Scheduler:
   ```bash
   npm run vehicle
   ```

4. To run the Priority Inbox (Stage 6):
   ```bash
   npm run priority
   ```
