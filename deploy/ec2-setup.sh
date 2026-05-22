#!/bin/bash

# EC2 Initial Setup Script for HRMS Backend
# Run this once on a fresh EC2 Ubuntu instance

set -e

echo "🔧 Setting up EC2 instance for HRMS Backend..."

# Update system
echo " Updating system packages..."
sudo apt update && sudo apt upgrade -y

# Install Docker
echo " Installing Docker..."
if ! command -v docker &> /dev/null; then
  curl -fsSL https://get.docker.com -o get-docker.sh
  sudo sh get-docker.sh
  rm get-docker.sh
  
  # Add user to docker group
  sudo usermod -aG docker $USER
  echo " Docker installed. Please log out and back in for group changes to take effect."
else
  echo "Docker already installed"
fi

# Install Docker Compose
echo "Installing Docker Compose..."
if ! command -v docker-compose &> /dev/null; then
  sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
  sudo chmod +x /usr/local/bin/docker-compose
  echo " Docker Compose installed"
else
  echo "Docker Compose already installed"
fi

# Create app directory
echo " Setting up application directory..."
mkdir -p ~/HRMS_Final_BE
cd ~/HRMS_Final_BE

# Create .env file template if not exists
if [ ! -f .env ]; then
  echo "📝 Creating .env template..."
  cat > .env << 'EOF'
# Database
MONGODB_URI=mongodb+srv://your-connection-string

# JWT
JWT_SECRET=your-jwt-secret
JWT_EXPIRES_IN=7d

# Application
PORT=8000
NODE_ENV=production

# Google Cloud Storage (if using)
GOOGLE_APPLICATION_CREDENTIALS=/app/hrms-477314-76abd42a40de.json

# Email Configuration
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=your-email
SMTP_PASS=your-password

# Azure AD (if using)
AZURE_CLIENT_ID=
AZURE_CLIENT_SECRET=
AZURE_TENANT_ID=
EOF
  echo "⚠️  Please edit .env file with your actual configuration"
fi

# Set up firewall (if using UFW)
echo "🔒 Configuring firewall..."
sudo ufw allow 22/tcp    # SSH
sudo ufw allow 80/tcp    # HTTP
sudo ufw allow 443/tcp   # HTTPS
sudo ufw allow 8000/tcp  # Application port
sudo ufw --force enable

echo ""
echo "✅ EC2 setup complete!"
echo ""
echo "📋 Next steps:"
echo "   1. Log out and back in for Docker group changes"
echo "   2. Edit ~/HRMS_Final_BE/.env with your configuration"
echo "   3. Copy your Google credentials JSON file to ~/HRMS_Final_BE/"
echo "   4. Run the deployment script or trigger the GitHub workflow"
