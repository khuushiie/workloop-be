#!/bin/bash

# HRMS Backend Deployment Script
# Usage: ./deploy.sh [tag]
# Example: ./deploy.sh latest OR ./deploy.sh v1.0.0

set -e

# Configuration
DOCKER_IMAGE="${DOCKER_USERNAME:-hrms}/hrms-backend"
TAG="${1:-latest}"
CONTAINER_NAME="hrms-backend"
APP_DIR="$HOME/HRMS_Final_BE"

echo "🚀 Deploying HRMS Backend..."
echo "   Image: $DOCKER_IMAGE:$TAG"
echo "   Container: $CONTAINER_NAME"
echo ""

# Navigate to app directory
cd "$APP_DIR"

# Pull latest image
echo "📦 Pulling Docker image..."
docker pull "$DOCKER_IMAGE:$TAG"

# Stop existing container
echo "🛑 Stopping existing container..."
docker stop "$CONTAINER_NAME" 2>/dev/null || true
docker rm "$CONTAINER_NAME" 2>/dev/null || true

# Run new container
echo "▶️  Starting new container..."
docker run -d \
  --name "$CONTAINER_NAME" \
  --restart unless-stopped \
  -p 8000:8000 \
  --env-file .env \
  -e GOOGLE_APPLICATION_CREDENTIALS=/app/hrms-477314-76abd42a40de.json \
  -v "$(pwd)/hrms-477314-76abd42a40de.json:/app/hrms-477314-76abd42a40de.json:ro" \
  "$DOCKER_IMAGE:$TAG"

# Wait for container to be healthy
echo "⏳ Waiting for container to start..."
sleep 10

# Check container status
if docker ps | grep -q "$CONTAINER_NAME"; then
  echo "✅ Container is running!"
  echo ""
  echo "📋 Container logs (last 20 lines):"
  docker logs --tail 20 "$CONTAINER_NAME"
else
  echo "❌ Container failed to start!"
  echo ""
  echo "📋 Container logs:"
  docker logs "$CONTAINER_NAME"
  exit 1
fi

# Clean up old images
echo ""
echo "🧹 Cleaning up old images..."
docker image prune -f

echo ""
echo "✅ Deployment complete!"
echo "   Access the API at: http://localhost:8000"
