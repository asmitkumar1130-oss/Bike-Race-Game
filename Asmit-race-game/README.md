# Solar Drift 🏍️

A 3D desert canyon motorcycle racing game built with React, TypeScript, Three.js, and Vite. Race through the landscape, use nitro boosts, and compete against rival riders.

## Play online

Once deployed, add your live game URL here: **[Play Solar Drift](PASTE_YOUR_DEPLOYED_URL_HERE)**.

## Features

- 3D racing environment powered by Three.js
- Rival riders and race standings
- Nitro boost, jumps, and dynamic terrain
- Race HUD, minimap, pause screen, and results screen
- Procedural engine and race sound effects
- Responsive touch controls on supported mobile screens

## Controls

| Key | Action |
|---|---|
| W / ↑ | Accelerate |
| S / ↓ | Brake / reverse |
| A / ← | Steer left |
| D / → | Steer right |
| Space | Nitro boost |
| C | Change camera |
| M | Toggle audio |
| Esc | Pause / resume |

## Run locally

### Requirements

- Node.js 22.12+ (or Node.js 20.19+)
- npm
- A modern browser with WebGL support

### Steps

1. Clone this repository:

   ```bash
   git clone https://github.com/YOUR-USERNAME/solar-drift.git
   cd solar-drift
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open the local URL printed in your terminal (normally `http://localhost:3000`).

To create and test a production build:

```bash
npm run build
npm run preview
```

## Deploy on Vercel

1. Push this repository to GitHub.
2. Sign in to [Vercel](https://vercel.com/) and choose **Add New → Project**.
3. Import the `solar-drift` GitHub repository.
4. Keep the detected Vite settings: Build Command `npm run build`, Output Directory `dist`.
5. Click **Deploy**.
6. Copy the public deployment URL and replace `PASTE_YOUR_DEPLOYED_URL_HERE` above with it.

Vercel will rebuild the live game when you push later changes to the connected GitHub branch.

## Tech stack

- React 19 + TypeScript
- Three.js
- Vite
- Tailwind CSS 4

## License

Add a license file if you want to specify how others may reuse or modify this project. Until then, don't assume that others have permission to reuse the code or assets.
