# Small Home 3D

An interactive first-person 3D architectural showcase built with **Three.js** and **Vite**. Roam freely through every room of a furnished 12m × 10m home (**Living Room**, **Kitchen & Dining**, **Hallway**, **Bedroom**, **Bathroom**) and its surrounding **Front Porch**, **Back Patio**, and fenced **Garden Yard** with procedural PBR textures, interactive doors and lighting, and switchable **Golden Hour** and **Cozy Night** atmospheres.

## Prerequisites

- [Node.js](https://nodejs.org/) (v18+ recommended; verified on v24.19.0) and npm
- For automated verification: Python 3 with `playwright` installed

## Setup & Run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`).

## Production Build & Preview

```bash
npm run build
npm run preview
```

## Controls

- **WASD / Arrow Keys**: Move
- **Shift**: Sprint
- **Click** (Pointer Lock) or **Click + Drag**: Look around (`ESC` releases pointer lock)
- **E / Click**: Interact with doors (`door_front`, `door_back`, `door_bedroom`, `door_bathroom`), lamps, fireplace, and porch lanterns
- **M**: Toggle lighting mood (`Golden Hour` / `Cozy Night`)
- **H**: Toggle controls help panel
- **1 – 7**: Quick-teleport across showcase viewpoints (`Porch`, `Living Room`, `Kitchen`, `Bedroom`, `Bathroom`, `Hallway`, `Back Patio`)

## Automated Verification

Run the end-to-end Playwright suite (builds the bundle, starts `vite preview`, tests free-roam traversal, collisions, interactions, and captures viewpoint screenshots):

```bash
python tests/verify_home_world.py
```

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the coordinate system, floorplan & wall contracts, registry API, module ownership, and `window.__HOME_WORLD__` automation hooks.
