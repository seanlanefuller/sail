
export class Renderer {
    constructor(simulation) {
        this.sim = simulation;
        this.canvas = document.getElementById('sim-canvas');
        this.ctx = this.canvas.getContext('2d');

        // Colors
        this.colorWater = '#0077be';
        this.colorHull = '#e0e0e0';
        this.colorDeck = '#d2b48c'; // Tan
        this.colorSail = '#ffffff';
        this.colorRudder = '#8b4513';

        // Particle System for Wake
        this.wakeParticles = [];
        this.lastWakeTime = 0;
        this.lastRenderTime = Date.now();

        // Water offset for wave animation
        this.waterOffX = 0;
        this.waterOffY = 0;

        this.resize();
        window.addEventListener('resize', () => this.resize());
    }

    resize() {
        const dpr = window.devicePixelRatio || 1;
        const rect = this.canvas.parentElement.getBoundingClientRect();

        this.canvas.width = rect.width * dpr;
        this.canvas.height = rect.height * dpr;

        this.ctx.scale(dpr, dpr);

        this.width = rect.width;
        this.height = rect.height;
    }

    render() {
        this.ctx.clearRect(0, 0, this.width, this.height);

        // Water Background (Static)
        this.ctx.fillStyle = this.colorWater;
        this.ctx.fillRect(0, 0, this.width, this.height);



        this.ctx.save();

        // Set Origin to Screen Center (World 0,0)
        this.ctx.translate(this.width / 2, this.height / 2);

        try {
            // Draw Static Environment (Water Grid, Coastline)
            this.drawEnvironment();
        } catch (e) {
            console.error("Env Render Error:", e);
        }

        try {
            // Draw Coastline (Static relative to world/screen)
            this.drawCoastline();

            // Update and Draw Wake (World coordinates)
            this.updateWake();
            this.drawWake();


            // Draw Obstacles
            this.drawObstacles();
            this.drawAIBoats();

            // Draw Autopilot Target
            this.drawAutopilotDebug();

            // Draw Boat (At its world position)
            this.drawBoat();
        } catch (e) {
            console.error("Render Error:", e);
        }

        this.ctx.restore();

        // HUD
        this.drawHUD();
    }

    updateWake() {
        const b = this.sim.boat;
        const time = Date.now();

        // Spawn particles based on speed
        // If speed > 0.05 kn (Very low threshold)
        if (b.speed > 0.05) {
            // Rate depends on speed
            // Faster rate (min 10 instead of 20)
            if (time - this.lastWakeTime > Math.max(10, 80 - b.speed * 15)) {
                // Spawn at stern (approx -25, 0 rotated by heading)
                // World coordinates
                const cosH = Math.cos(b.heading);
                const sinH = Math.sin(b.heading);

                // Stern pos relative to center
                const sx = -25;
                const sy = (Math.random() - 0.5) * 10; // Width of wake

                // World pos of stern
                const wx = b.x + (sx * cosH - sy * sinH);
                const wy = b.y + (sx * sinH + sy * cosH);

                this.wakeParticles.push({
                    x: wx,
                    y: wy,
                    life: 1.0,
                    size: 2 + Math.random() * 3
                });
                this.lastWakeTime = time;
            }
        }

        // Update life
        for (let i = this.wakeParticles.length - 1; i >= 0; i--) {
            const p = this.wakeParticles[i];
            p.life -= 0.01; // Fade out
            p.size += 0.05; // Expand
            if (p.life <= 0) {
                this.wakeParticles.splice(i, 1);
            }
        }
    }

    drawWake() {
        const b = this.sim.boat;

        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';

        for (const p of this.wakeParticles) {
            // World coordinates are p.x, p.y
            // Canvas origin is already centered on World 0,0
            // so we just draw at p.x, p.y

            // Optimization: Don't draw if off screen (relative to center)
            if (Math.abs(p.x) > this.width / 2 + 50 || Math.abs(p.y) > this.height / 2 + 50) continue;

            this.ctx.globalAlpha = p.life * 0.4;
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            this.ctx.fill();
        }
        this.ctx.globalAlpha = 1.0;
    }

    drawEnvironment() {
        // Static Grid (Fixed to World 0,0)
        const gridSize = 100;
        // Draw grid relative to center (0,0)
        // Range: large enough to cover screen
        const rangeX = this.width / 2 + 50;
        const rangeY = this.height / 2 + 50;

        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        this.ctx.lineWidth = 1;
        this.ctx.beginPath();

        // Vertical lines
        for (let x = -Math.floor(rangeX / gridSize) * gridSize; x <= rangeX; x += gridSize) {
            this.ctx.moveTo(x, -rangeY);
            this.ctx.lineTo(x, rangeY);
        }
        // Horizontal lines
        for (let y = -Math.floor(rangeY / gridSize) * gridSize; y <= rangeY; y += gridSize) {
            this.ctx.moveTo(-rangeX, y);
            this.ctx.lineTo(rangeX, y);
        }
        this.ctx.stroke();

        // Water Waves (Drifting with wind)
        const now = Date.now();
        const dt = (now - this.lastRenderTime) / 1000;
        this.lastRenderTime = now;

        const waveSpeed = 20;
        const windDir = this.sim.wind.direction;

        // Accumulate drift
        this.waterOffX += -Math.sin(windDir) * waveSpeed * dt;
        this.waterOffY += Math.cos(windDir) * waveSpeed * dt;

        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        const speckSize = 150;

        const startX = Math.floor((-rangeX - this.waterOffX) / speckSize);
        const endX = Math.floor((rangeX - this.waterOffX) / speckSize) + 1;
        const startY = Math.floor((-rangeY - this.waterOffY) / speckSize);
        const endY = Math.floor((rangeY - this.waterOffY) / speckSize) + 1;

        for (let i = startX; i < endX; i++) {
            for (let j = startY; j < endY; j++) {
                // Seed
                let seed = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
                seed = seed - Math.floor(seed);
                const bx = seed;
                seed = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
                seed = seed - Math.floor(seed);
                const by = seed;

                // Base pos
                const baseWx = (i + bx) * speckSize;
                const baseWy = (j + by) * speckSize;

                // Actual pos = Base + Drift
                const wx = baseWx + this.waterOffX;
                const wy = baseWy + this.waterOffY;

                // Draw if in view
                // Since we are translated to center, coords are -w/2 to w/2
                if (Math.abs(wx) < rangeX && Math.abs(wy) < rangeY) {
                    this.ctx.beginPath();
                    this.ctx.arc(wx, wy, 2, 0, Math.PI * 2);
                    this.ctx.fill();
                }
            }
        }

        // Wind Arrows on Water
        // Draw a field of arrows representing wind flow
        const arrowSpacing = 200;

        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        this.ctx.lineWidth = 2;

        // Cover the visible area
        const aRangeX = this.width / 2 + arrowSpacing;
        const aRangeY = this.height / 2 + arrowSpacing;

        // Align to grid
        // Start from a multiple of arrowSpacing <= -aRangeX
        const startAX = Math.floor(-aRangeX / arrowSpacing) * arrowSpacing;
        const startAY = Math.floor(-aRangeY / arrowSpacing) * arrowSpacing;

        for (let x = startAX; x <= aRangeX; x += arrowSpacing) {
            for (let y = startAY; y <= aRangeY; y += arrowSpacing) {
                this.drawArrow(x, y, windDir, 30);
            }
        }
    }

    drawCoastline() {
        // Draw a "Land" border around the viewport
        this.ctx.fillStyle = '#2d6a4f'; // Green Land color

        // Dimensions relative to center
        const w = this.width / 2;
        const h = this.height / 2;

        if (w < 1 || h < 1) return;

        const margin = 50; // Water visible until margin

        // Use deterministic time for wave crash effect? Or just static jaggy.
        // User said "simulation of waves crashing... causing wiggle".
        // Let's make it static but slightly animated with a slow phase shift.
        const time = Date.now() / 1000;

        // We will draw 4 big polygons for Top, Bottom, Left, Right land masses.

        // Top Coast
        this.ctx.beginPath();
        this.ctx.moveTo(-w, -h);
        this.ctx.lineTo(w, -h);
        // Jagged edge along ~ -h + margin
        const steps = 40;
        const stepX = (2 * w) / steps;
        if (stepX < 0.1) return;

        for (let x = w; x >= -w; x -= stepX) {
            let wave = Math.sin(x * 0.05 + time) * 5; // Slow wave
            let y = -h + margin + Math.sin(x * 0.02) * 20 + wave;
            this.ctx.lineTo(x, y);
        }
        this.ctx.fill();

        // Bottom Coast
        this.ctx.beginPath();
        this.ctx.moveTo(-w, h);
        this.ctx.lineTo(w, h);
        for (let x = w; x >= -w; x -= stepX) {
            let wave = Math.sin(x * 0.05 + time + 2) * 5;
            let y = h - margin + Math.sin(x * 0.03 + 2) * 20 + wave;
            this.ctx.lineTo(x, y);
        }
        this.ctx.fill();

        // Left Coast
        const stepY = (2 * h) / steps;
        if (stepY < 0.1) return;

        this.ctx.beginPath();
        this.ctx.moveTo(-w, -h);
        this.ctx.lineTo(-w, h);
        for (let y = h; y >= -h; y -= stepY) {
            let wave = Math.sin(y * 0.05 + time + 4) * 5;
            let yPos = y;
            let x = -w + margin + Math.sin(y * 0.04) * 20 + wave;
            this.ctx.lineTo(x, yPos);
        }
        this.ctx.fill();

        // Right Coast
        this.ctx.beginPath();
        this.ctx.moveTo(w, -h);
        this.ctx.lineTo(w, h);
        for (let y = h; y >= -h; y -= stepY) {
            let wave = Math.sin(y * 0.05 + time + 1) * 5;
            let yPos = y;
            let x = w - margin + Math.sin(y * 0.02 + 4) * 20 + wave;
            this.ctx.lineTo(x, yPos);
        }
        this.ctx.fill();
    }

    drawArrow(x, y, angle, len) {
        this.ctx.save();
        this.ctx.translate(x, y);
        this.ctx.rotate(angle);

        this.ctx.beginPath();
        this.ctx.moveTo(-len / 2, 0);
        this.ctx.lineTo(len / 2, 0);
        this.ctx.lineTo(len / 2 - 5, -5);
        this.ctx.moveTo(len / 2, 0);
        this.ctx.lineTo(len / 2 - 5, 5);
        this.ctx.stroke();

        this.ctx.restore();
    }

    drawBoat() {
        const b = this.sim.boat;

        this.ctx.save();
        // Translate to boat world pos
        this.ctx.translate(b.x, b.y);
        this.ctx.rotate(b.heading);

        // Draw Hull
        this.ctx.fillStyle = this.colorHull;
        this.ctx.beginPath();
        this.ctx.moveTo(25, 0); // Bow
        this.ctx.bezierCurveTo(10, 15, -20, 15, -25, 10); // Starboard Side
        this.ctx.lineTo(-25, -10); // Stern
        this.ctx.bezierCurveTo(-20, -15, 10, -15, 25, 0); // Port Side
        this.ctx.fill();
        this.ctx.stroke();

        // Deck Details (Mast)
        this.ctx.fillStyle = '#333';
        this.ctx.beginPath();
        this.ctx.arc(0, 0, 3, 0, Math.PI * 2);
        this.ctx.fill();

        // Rudder (Visual only, relative to boat)
        this.ctx.save();
        this.ctx.translate(-25, 0);
        this.ctx.rotate(b.rudderAngle * Math.PI / 180);
        this.ctx.fillStyle = this.colorRudder;
        this.ctx.fillRect(0, -2, -15, 4); // Stick out back
        this.ctx.restore();

        // Sail
        if (b.sailState === 'unfurled') {
            this.ctx.save();
            // Sail Angle is relative to boat
            // BUT in physics we calculated 'boomAngle' dynamically based on wind.
            // For now, let's visualize the "Sheet Limit" (the input)
            // Or better, visualize where the sail *is* (Physics should expose this?)
            // Physics: boomAngle calculated locally. 
            // Re-calc here or store in boat? Storing is better.

            // For now use Input Angle * Sign(Wind) logic for simple visual
            // Wind Angle relative to boat
            // We need Apparent Wind for this visual
            // Let's pass appWind from simulation or recalc

            // Re-calc app wind roughly for visual
            const vSq = b.vx * b.vx + b.vy * b.vy;
            const v = Math.sqrt(vSq);
            // ... let's just use input val for now to verify controls work
            // boom is visually at sailAngle? NO, sailAngle is limit.

            // Let's draw the Boom at sailAngle (starboard/port depending on wind)
            // Just assume Stbd tack for now or use sim state if stored

            // Use calculated boom angle from physics
            const visualSailAngle = b.boomAngle;

            this.ctx.rotate(visualSailAngle);

            this.ctx.strokeStyle = this.colorSail;
            this.ctx.lineWidth = 4;
            this.ctx.beginPath();
            this.ctx.moveTo(0, 0);
            this.ctx.lineTo(-40, 0); // Boom length
            this.ctx.stroke();

            // Sail Curve (Quadratic)
            this.ctx.fillStyle = 'rgba(255,255,255,0.8)';
            this.ctx.beginPath();
            this.ctx.moveTo(0, 0);
            this.ctx.quadraticCurveTo(-20, 10, -40, 0); // Billow
            this.ctx.fill();

            this.ctx.restore();
        }

        this.ctx.restore();
    }

    drawHUD() {
        // Wind Sock
        const sock = document.getElementById('wind-sock');
        if (sock) {
            // Rotate sock to face OPPOSITE of wind direction (it points downwind)
            // Sim Wind Direction is FLOW direction. So sock points in that direction.
            // Canvas logic: 0 is Right. 
            // CSS Transform rotate(deg). 0 deg is usually Up.
            // Need to calibrate visual.
            const angleDeg = this.sim.wind.direction * 180 / Math.PI;
            sock.style.transform = `rotate(${angleDeg}deg)`;
        }
    }

    drawObstacles() {
        for (const buoy of this.sim.buoys) {
            // Draw Buoy
            this.ctx.fillStyle = buoy.color;
            this.ctx.beginPath();
            this.ctx.arc(buoy.x, buoy.y, buoy.radius, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.strokeStyle = '#fff';
            this.ctx.lineWidth = 1;
            this.ctx.stroke();

            // Bobbing effect?
            // Shadow
            this.ctx.fillStyle = 'rgba(0,0,0,0.3)';
            this.ctx.beginPath();
            this.ctx.arc(buoy.x + 2, buoy.y + 2, buoy.radius, 0, Math.PI * 2);
            this.ctx.fill();
        }

        // DEBUG: Draw Force Vectors
        /*
        const b = this.sim.boat;
        this.ctx.save();
        this.ctx.translate(b.x, b.y);
        
        // Sail Force (Green)
        this.ctx.strokeStyle = 'lime';
        this.ctx.beginPath();
        this.ctx.moveTo(0,0);
        this.ctx.lineTo(this.sim.sailForceX * 0.1, this.sim.sailForceY * 0.1);
        this.ctx.stroke();
        
        this.ctx.restore();
        */
    }

    drawAIBoats() {
        for (const b of this.sim.aiBoats) {
            this.ctx.save();
            this.ctx.translate(b.x, b.y);
            this.ctx.rotate(b.heading);

            // Simple Hull
            this.ctx.fillStyle = '#8899aa';
            this.ctx.beginPath();
            this.ctx.ellipse(0, 0, 20, 8, 0, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.stroke();

            // Sail (White triangle)
            this.ctx.fillStyle = '#eee';
            this.ctx.beginPath();
            this.ctx.moveTo(5, 0);
            this.ctx.lineTo(-5, 0);
            this.ctx.lineTo(-10, 15); // Sail out?
            this.ctx.fill();

            this.ctx.restore();
        }

        // This restore matches the save in drawAIBoats? No, drawAIBoats doesn't have an outer save anymore?
        // Wait, drawAIBoats loop has save/restore.
        // But drawAIBoats itself is called from render() which has a try/catch.

        // The error is likely due to 'this.ctx.restore();' being outside a function block.
        // Lines 479-480 seem to be "floating".
        // Let's just close the drawAIBoats method properly.
    }

    // Draw Autopilot Debug Info
    drawAutopilotDebug() {
        if (!this.sim || !window.app || !window.app.autopilot || !window.app.autopilot.enabled) return;

        const ap = window.app.autopilot;
        const b = this.sim.boat;
        const target = ap.waypoints[ap.currentWP];

        this.ctx.save();
        this.ctx.strokeStyle = 'rgba(255, 255, 0, 0.5)';
        this.ctx.setLineDash([5, 5]);
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.moveTo(b.x, b.y);
        this.ctx.lineTo(target.x, target.y);
        this.ctx.stroke();

        // Draw Target Circle
        this.ctx.fillStyle = 'rgba(255, 255, 0, 0.3)';
        this.ctx.beginPath();
        this.ctx.arc(target.x, target.y, 20, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
    }
}
