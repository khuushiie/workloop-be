# HRMS Backend Deployment Guide

## Overview

This guide covers deploying the HRMS Backend to AWS EC2 using GitHub Actions CI/CD.

## Architecture

```
GitHub (push) → GitHub Actions → Build Docker Image → Push to Docker Hub → Deploy to EC2
```

## Prerequisites

1. **Docker Hub Account** - For storing Docker images
2. **AWS EC2 Instance** - Ubuntu 22.04 or later
3. **GitHub Repository** - With Actions enabled

## Initial EC2 Setup

### 1. Connect to EC2

```bash
ssh -i "new-2026.pem" ubuntu@ec2-16-171-228-200.eu-north-1.compute.amazonaws.com
```

### 2. Run Setup Script

Copy and run the setup script on your EC2 instance:

```bash
# Download and run setup script
curl -fsSL https://raw.githubusercontent.com/YOUR_USERNAME/HRMS_Final_BE/main/deploy/ec2-setup.sh | bash
```

Or manually:

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER

# Log out and back in, then verify
docker --version
```

### 3. Configure Environment

```bash
cd ~/HRMS_Final_BE

# Edit environment variables
nano .env

# Copy Google credentials file
# (transfer from local machine)
```

## GitHub Secrets Configuration

Add the following secrets in your GitHub repository:

**Settings → Secrets and variables → Actions → New repository secret**

| Secret Name | Description | Example |
|-------------|-------------|---------|
| `DOCKER_USERNAME` | Docker Hub username | `yourusername` |
| `DOCKER_PASSWORD` | Docker Hub password/token | `dckr_pat_xxx` |
| `EC2_SSH_PRIVATE_KEY` | Contents of your .pem file | `-----BEGIN RSA PRIVATE KEY-----...` |

### Getting EC2_SSH_PRIVATE_KEY

1. Open your `.pem` file in a text editor
2. Copy the entire contents (including BEGIN and END lines)
3. Paste as the secret value

```bash
# On Windows (PowerShell)
Get-Content new-2026.pem | Set-Clipboard

# On Mac/Linux
cat new-2026.pem | pbcopy  # Mac
cat new-2026.pem | xclip   # Linux
```

## Deployment

### Automatic Deployment

Push to `main` or `master` branch triggers automatic deployment:

```bash
git add .
git commit -m "Deploy: your changes"
git push origin main
```

### Manual Deployment

1. Go to **Actions** tab in GitHub
2. Select **Deploy HRMS Backend** workflow
3. Click **Run workflow**

### Manual Deployment via SSH

```bash
# SSH into EC2
ssh -i "new-2026.pem" ubuntu@ec2-16-171-228-200.eu-north-1.compute.amazonaws.com

# Run deployment script
cd ~/HRMS_Final_BE
./deploy/deploy.sh
```

## Monitoring

### View Logs

```bash
# All logs
docker logs hrms-backend

# Follow logs (real-time)
docker logs -f hrms-backend

# Last 100 lines
docker logs --tail 100 hrms-backend
```

### Container Status

```bash
# Check running containers
docker ps

# Check container health
docker inspect hrms-backend --format='{{.State.Health.Status}}'
```

### Resource Usage

```bash
docker stats hrms-backend
```

## Rollback

To rollback to a previous version:

```bash
# List available tags
docker images | grep hrms-backend

# Deploy specific version using commit SHA
./deploy/deploy.sh abc123def

# Or pull and run manually
docker pull yourusername/hrms-backend:abc123def
docker stop hrms-backend
docker rm hrms-backend
docker run -d --name hrms-backend ... yourusername/hrms-backend:abc123def
```

## Troubleshooting

### Container Won't Start

```bash
# Check logs
docker logs hrms-backend

# Check environment variables
docker exec hrms-backend env | grep -v PASSWORD
```

### Port Already in Use

```bash
# Find process using port 8000
sudo lsof -i :8000

# Kill it if needed
sudo kill -9 <PID>
```

### Out of Disk Space

```bash
# Clean up Docker resources
docker system prune -a

# Check disk usage
df -h
```

### Permission Denied

```bash
# Ensure user is in docker group
groups $USER

# If not, add and re-login
sudo usermod -aG docker $USER
```

## Security Notes

1. **Never commit `.env` files** to the repository
2. **Keep your `.pem` file secure** - don't share or commit it
3. **Use Docker Hub access tokens** instead of passwords
4. **Regularly update** system packages and Docker images
5. **Consider using AWS ECR** for private image storage

## File Structure

```
HRMS_Final_BE/
├── .github/
│   └── workflows/
│       └── deploy.yml      # GitHub Actions workflow
├── deploy/
│   ├── deploy.sh           # Manual deployment script
│   ├── docker-compose.yml  # Docker Compose configuration
│   ├── ec2-setup.sh        # EC2 initial setup script
│   └── DEPLOYMENT.md       # This guide
├── Dockerfile              # Docker build configuration
├── .env                    # Environment variables (not in repo)
└── ...
```

## Support

For issues with deployment:
1. Check GitHub Actions logs for build errors
2. Check Docker logs on EC2 for runtime errors
3. Verify all secrets are configured correctly
4. Ensure EC2 security group allows inbound traffic on port 8000
