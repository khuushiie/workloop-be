# HRMS Backend API

A comprehensive NestJS backend for the HR Management System with MongoDB integration.

## Features

- **Authentication & Authorization**: JWT-based authentication with role-based access control
- **User Management**: CRUD operations for users with admin/user roles
- **Employee Management**: Complete employee lifecycle management
- **Leave Management**: Leave requests, approvals, and credits tracking
- **Timesheet Management**: Timesheet submissions and approvals
- **Database Integration**: MongoDB with Mongoose ODM
- **API Documentation**: RESTful API with proper validation

## Tech Stack

- **Framework**: NestJS
- **Database**: MongoDB
- **ORM**: Mongoose
- **Authentication**: JWT + Passport
- **Validation**: class-validator + class-transformer
- **Language**: TypeScript

## Installation

1. Install dependencies:
```bash
npm install
```

2. Create environment file:
```bash
cp env.example .env
```

3. Update the `.env` file with your MongoDB connection string and JWT secret.

## Environment Variables

```env
# Database Configuration
MONGODB_URI=mongodb://tsm:tsm8808@34.9.228.73:27017/hrms

# JWT Configuration
JWT_SECRET=your-super-secret-jwt-key-change-in-production
JWT_EXPIRES_IN=7d

# Server Configuration
PORT=3001
NODE_ENV=development

# CORS Configuration
CORS_ORIGIN=http://localhost:5173
```

## Running the Application

### Development
```bash
npm run start:dev
```

### Production
```bash
npm run build
npm run start:prod
```

## API Endpoints

### Authentication
- `POST /api/auth/login` - User login
- `POST /api/auth/register` - User registration
- `GET /api/auth/profile` - Get user profile

### Users (Admin only)
- `GET /api/users` - Get all users
- `GET /api/users/stats` - Get user statistics
- `GET /api/users/:id` - Get user by ID

### Employees (Admin only)
- `POST /api/employees` - Create employee
- `GET /api/employees` - Get all employees
- `GET /api/employees/stats` - Get employee statistics
- `GET /api/employees/department/:department` - Get employees by department
- `GET /api/employees/status/:status` - Get employees by status
- `GET /api/employees/:id` - Get employee by ID
- `PATCH /api/employees/:id` - Update employee
- `DELETE /api/employees/:id` - Delete employee

### Leave Management
- `POST /api/leave/requests` - Create leave request
- `GET /api/leave/requests` - Get all leave requests (Admin)
- `GET /api/leave/requests/pending` - Get pending requests (Admin)
- `GET /api/leave/requests/user/:userId` - Get user's leave requests
- `GET /api/leave/requests/:id` - Get leave request by ID
- `PATCH /api/leave/requests/:id` - Update leave request (Admin)
- `DELETE /api/leave/requests/:id` - Delete leave request (Admin)

### Leave Credits
- `POST /api/leave/credits` - Create leave credit (Admin)
- `GET /api/leave/credits` - Get all leave credits (Admin)
- `GET /api/leave/credits/user/:userId` - Get user's leave credits
- `GET /api/leave/credits/:id` - Get leave credit by ID
- `PATCH /api/leave/credits/:id` - Update leave credit (Admin)

### Timesheet Management
- `POST /api/timesheet` - Create timesheet
- `GET /api/timesheet` - Get all timesheets (Admin)
- `GET /api/timesheet/pending` - Get pending timesheets (Admin)
- `GET /api/timesheet/user/:userId` - Get user's timesheets
- `GET /api/timesheet/:id` - Get timesheet by ID
- `PATCH /api/timesheet/:id` - Update timesheet (Admin)
- `DELETE /api/timesheet/:id` - Delete timesheet (Admin)
- `GET /api/timesheet/stats/summary` - Get timesheet statistics (Admin)

## Default Credentials

The application automatically seeds the database with default users:

### Admin User
- Username: `admin`
- Password: `admin123`
- Role: `admin`

### Regular User
- Username: `john.doe`
- Password: `user123`
- Role: `user`

## Database Schema

### Users
- username (unique)
- name
- email (unique)
- password (hashed)
- role (admin/user)
- department
- joinDate

### Employees
- employeeId (unique)
- firstName, lastName
- email (unique)
- phone
- department, position
- joinDate, salary
- employmentType
- status
- manager
- address (nested object)
- emergencyContact (nested object)

### Leave Requests
- userId, userName
- leaveType (vacation/sick/personal/emergency)
- startDate, endDate, days
- reason
- status (pending/approved/rejected)
- appliedDate
- approvedBy, approvedDate
- rejectionReason

### Leave Credits
- userId, userName
- leaveType
- allocated, used, remaining
- year

### Timesheets
- userId, userName
- date
- hoursWorked
- description
- status (pending/approved/rejected)
- submittedDate
- approvedBy, approvedDate

## Security Features

- JWT-based authentication
- Password hashing with bcrypt
- Role-based access control
- Input validation with class-validator
- CORS configuration
- Environment-based configuration

## Development

### Scripts
- `npm run start:dev` - Start in development mode with hot reload
- `npm run build` - Build the application
- `npm run start:prod` - Start in production mode
- `npm run lint` - Run ESLint
- `npm run test` - Run tests

### Database Seeding
The application automatically seeds the database with sample data on first startup. This includes:
- Default admin and user accounts
- Sample employees
- The seeding process is idempotent and won't duplicate data

## API Response Format

All API responses follow a consistent format:

```json
{
  "success": true,
  "data": {...},
  "message": "Success message"
}
```

Error responses:
```json
{
  "success": false,
  "error": "Error message",
  "statusCode": 400
}
```

## Authentication

All protected endpoints require a valid JWT token in the Authorization header:
```
Authorization: Bearer <your-jwt-token>
```

## Role-Based Access

- **Admin**: Full access to all endpoints
- **User**: Limited access to own data and basic operations

## CORS Configuration

The API is configured to accept requests from `http://localhost:5173` (Vite dev server) by default. Update the `CORS_ORIGIN` environment variable for production. 