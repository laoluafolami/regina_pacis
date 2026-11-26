#!/bin/bash
cd "$(dirname "$0")/backend"
node server.js &
BACKEND_PID=$!
cd "$(dirname "$0")/frontend"
npm run dev
trap "kill $BACKEND_PID" EXIT
