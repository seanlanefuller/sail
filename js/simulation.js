export class Simulation {
    constructor() {
        // Boat State
        this.boat = {
            x: 0,
            y: 0,
            heading: 0, // Radians, 0 = North, Clockwise positive
            speed: 0, // Knots
            vx: 0, // World x velocity (m/s)
            vy: 0, // World y velocity (m/s)
            rudderAngle: 0, // Degrees
            sailAngle: 0, // Degrees (relative to boat centerline)
            sailState: 'unfurled', // 'furled', 'unfurled'
            heel: 0, // Degrees of tilt (visual mostly)
            mass: 600, // kg (Lighter for more responsiveness)
            appWindSpeed: 0,
            appWindAngle: 0,
            boomAngle: 0,
            anchorDropped: false
        };

        // Obstacles
        this.buoys = [
            { id: 1, x: 200, y: 200, radius: 5, color: 'red' },
            { id: 2, x: 400, y: -100, radius: 5, color: 'green' },
            { id: 3, x: -300, y: 300, radius: 5, color: 'red' },
            { id: 4, x: -200, y: -400, radius: 5, color: 'green' }
        ];

        this.aiBoats = [
            { id: 1, x: -400, y: 100, heading: Math.PI / 2, speed: 3, vx: 0, vy: 0, radius: 20, timer: 0 },
            { id: 2, x: 300, y: -300, heading: 0, speed: 4, vx: 0, vy: 0, radius: 20, timer: 0 }
        ];

        // Map Bounds (for collision)
        this.mapBounds = { w: 2000, h: 1400 }; // +/- 1000, +/- 700

        // Environment State
        this.wind = {
            speed: 15, // Knots (Increased base wind)
            direction: -Math.PI / 2, // From North (Up)
            baseDirection: -Math.PI / 2,
            baseSpeed: 15,
            time: 0
        };

        // Constants
        this.KNOTS_TO_MS = 0.514444;
        this.DT_STEP = 0.05; // Fixed physics step
    }

    update(dt) {
        // Update env
        this.updateWind(dt);
        this.updateAIBoats(dt);

        // Physics substeps for stability
        let steps = Math.ceil(dt / this.DT_STEP);
        let subDt = dt / steps;

        for (let i = 0; i < steps; i++) {
            this.updatePhysics(subDt);
        }

        this.checkCollisions();
    }

    updateAIBoats(dt) {
        // Simple AI: Sail straight, turn if hitting bounds
        for (const b of this.aiBoats) {
            // Move
            b.vx = Math.cos(b.heading) * b.speed * this.KNOTS_TO_MS;
            b.vy = Math.sin(b.heading) * b.speed * this.KNOTS_TO_MS;

            b.x += b.vx * dt;
            b.y += b.vy * dt;

            // Bounds check / Turn
            if (b.x > this.mapBounds.w / 2 - 100 || b.x < -this.mapBounds.w / 2 + 100 ||
                b.y > this.mapBounds.h / 2 - 100 || b.y < -this.mapBounds.h / 2 + 100) {
                // Turn around slowly
                b.heading += 1 * dt; // Turn
            } else {
                // Random wiggle
                b.heading += (Math.random() - 0.5) * 0.1 * dt;
            }
        }
    }

    checkCollisions() {
        const b = this.boat;
        // Boat Radius approx 10m (visual is 50px long -> ~10m?)
        const r = 10;

        // 1. Coastline (Bounds)
        // Map is box for collision
        const mw = this.mapBounds.w / 2 - 50; // Inner margin
        const mh = this.mapBounds.h / 2 - 50;

        if (b.x > mw || b.x < -mw || b.y > mh || b.y < -mh) {
            this.handleCrash("Ran aground!");
        }

        // 2. Buoys
        for (const buoy of this.buoys) {
            const distSq = (b.x - buoy.x) ** 2 + (b.y - buoy.y) ** 2;
            if (distSq < (r + buoy.radius) ** 2) {
                this.handleCrash("Hit a buoy!");
            }
        }

        // 3. AI Boats
        for (const ai of this.aiBoats) {
            const distSq = (b.x - ai.x) ** 2 + (b.y - ai.y) ** 2;
            if (distSq < (r + ai.radius) ** 2) {
                this.handleCrash("Collision with another boat!");
            }
        }
    }

    handleCrash(msg) {
        // Stop boat
        this.boat.speed = 0;
        this.boat.vx = 0;
        this.boat.vy = 0;
        // console.log("CRASH: " + msg);
        // Could trigger UI alert here, but for now just stop.
        // Bounce slightly?
        this.boat.vx = -Math.cos(this.boat.heading) * 1;
        this.boat.vy = -Math.sin(this.boat.heading) * 1;
    }

    updateWind(dt) {
        this.wind.time += dt;

        // Random Walk for Wind Direction
        // Smoothed noise
        const variation = Math.sin(this.wind.time * 0.1) * 0.2 + Math.sin(this.wind.time * 0.03) * 0.5;
        this.wind.direction = this.wind.baseDirection + variation * 0.5; // oscillate around base

        // Wind Speed Gusts
        const gust = Math.sin(this.wind.time * 0.5) * 5 + Math.random() * 2; // Stronger gusts
        this.wind.speed = Math.max(5, this.wind.baseSpeed + gust);
    }

    updatePhysics(dt) {
        const b = this.boat;

        // --- 1. Environmental Constants & State ---
        const AIR_RHO = 1.225; // kg/m^3
        const WATER_RHO = 1000; // kg/m^3
        const SAIL_AREA = 60; // m^2
        const HULL_DRAG_COEFF = 2.5; // Drag coefficient for hull
        const KEEL_AC_COEFF = 40.0; // Keel Lift slope
        const KEEL_AREA = 2.5; // m^2

        // Wind Speed in m/s
        const windSpeedMs = this.wind.speed * this.KNOTS_TO_MS;

        // --- 2. Calculate Apparent Wind ---
        // True Wind Vector (World Frame)
        // Wind Direction is "From". Flow is "Towards" (+PI).
        const trueWindDir = this.wind.direction + Math.PI;
        const vTwX = Math.cos(trueWindDir) * windSpeedMs;
        const vTwY = Math.sin(trueWindDir) * windSpeedMs;

        // Apparent Wind Vector = True Wind - Boat Velocity
        const vAwX = vTwX - b.vx;
        const vAwY = vTwY - b.vy;

        // Apparent Wind Speed & Angle
        const appWindSpeedSq = vAwX * vAwX + vAwY * vAwY;
        const appWindSpeed = Math.sqrt(appWindSpeedSq);
        const appWindAngle = Math.atan2(vAwY, vAwX);

        // Store for UI
        b.appWindSpeed = appWindSpeed / this.KNOTS_TO_MS;
        b.appWindAngle = appWindAngle;

        // --- 3. Sail Aerodynamics (Lift & Drag) ---
        let fxSail = 0;
        let fySail = 0;
        let boomAngle = 0;

        if (b.sailState === 'unfurled') {
            // Angle of Attack (Alpha)
            // Sail Angle (Sheet Limit) is limit from centerline (0 to 90 deg).
            // The sail will fill to the leeward side up to this limit.

            // Apparent wind relative to boat heading
            let windRelHeading = appWindAngle - b.heading;
            // Normalize
            while (windRelHeading <= -Math.PI) windRelHeading += Math.PI * 2;
            while (windRelHeading > Math.PI) windRelHeading -= Math.PI * 2;

            // Determine Boom Angle
            // The wind pushes the boom away from the wind direction.
            // Angle limits: +/- sailAngle (radians)
            const sheetLimit = b.sailAngle * (Math.PI / 180);

            // If wind is from left (positive windRelHeading?), boom goes right (negative).
            // windRelHeading: 0 = Head to wind. PI = Stern.
            // If windRelHeading > 0, wind from Starboard? No. 
            // Heading=0 (North/Up). Wind=PI/2 (East/Right). Diff=PI/2.
            // Wind from Right. Boom should go Left (Positive).
            // Actually, wait. 
            // Heading = -PI/2 (North).
            // Wind Flow = PI/2 (South).
            // Relative = PI. (Stern). Boom can stay center or go either way.

            // Standard Sim Logic:
            // Boom angle takes the sign of the wind relative angle?
            // If wind is from Right (Positive Rel?), Boom goes Left.
            // Let's use the windRelHeading directly.

            // Aerodynamic Alpha is angle between Chord Line (Boom) and Apparent Wind.
            // Ideal Alpha is small (~15-20 deg).

            // We set boomAngle to be blown by wind, clamped by sheet.
            // If windRelHeading is +45. Boom goes to +45? No, wind pushes it.
            // Force aligns boom with wind, unless stopped by sheet.
            // So boom wants to equal windRelHeading.

            let targetBoom = windRelHeading;
            // Clamp to +/- sheetLimit
            if (targetBoom > sheetLimit) targetBoom = sheetLimit;
            if (targetBoom < -sheetLimit) targetBoom = -sheetLimit;

            boomAngle = targetBoom;

            // Alpha = Angle between App Wind and Boom
            // windRelHeading is AppWind angle relative to boat.
            // BoomAngle is Boom relative to boat.
            // Alpha = windRelHeading - boomAngle.
            let alpha = windRelHeading - boomAngle;

            // Lift and Drag Coefficients
            // Simple model: 
            // Cl = 1.5 * sin(2 * alpha)
            // Cd = 0.05 + 0.3 * (1 - cos(2 * alpha)) (Drag increases as alpha increases)
            // Or simpler Cd = 0.05 + Cl^2 / (PI * AR)

            const Cl = 1.6 * Math.sin(2 * alpha);
            // const Cd = 0.05 + 0.1 * Math.abs(alpha); // Basic drag
            // Polars for Cd usually quadratic with Lift
            const Cd = 0.04 + (Cl * Cl) * 0.15;

            // Dynamic Pressure
            const q = 0.5 * AIR_RHO * appWindSpeedSq * SAIL_AREA;

            const lift = Cl * q;
            const drag = Cd * q;

            // Force Vectors in Boat Frame
            // Drag acts parallel to App Wind.
            // Lift acts perpendicular to App Wind.
            // Direction of lift?
            // Be careful with signs.
            // If Alpha > 0 (Sail is to "Left" of Wind?), Lift points "Right" relative to wind?
            // Actually, Lift is usually defined perpendicular to flow.
            // Vector rotation:
            // Flow Arrow. Lift is 90 deg rotation.
            // Sign of Cl determines Left/Right.
            // LiftVector Angle = AppWindAngle - PI/2.

            // Convert to World Forces
            const liftAngle = appWindAngle - Math.PI / 2;
            const dragAngle = appWindAngle; // Drag with flow

            const fxL = Math.cos(liftAngle) * lift;
            const fyL = Math.sin(liftAngle) * lift;

            const fxD = Math.cos(dragAngle) * drag;
            const fyD = Math.sin(dragAngle) * drag;

            fxSail = fxL + fxD;
            fySail = fyL + fyD;

            b.boomAngle = boomAngle;

            // Store Sail Force for Debug
            this.sailForceX = fxSail;
            this.sailForceY = fySail;
        }

        // --- 4. Hydrodynamics (Hull & Keel) ---
        // Velocity in Boat Frame
        // Project Boat Velocity onto Heading (Surge) and Perpendicular (Sway)

        // Heading Vector
        const hx = Math.cos(b.heading);
        const hy = Math.sin(b.heading);
        // Perpendicular Vector (Port? Left of Heading)
        // Heading + PI/2
        const px = -hy; // cos(h+90) = -sin(h)
        const py = hx;  // sin(h+90) = cos(h)

        // Surge Speed (Forward positive)
        const vSurge = b.vx * hx + b.vy * hy;
        // Sway Speed (Port positive)
        const vSway = b.vx * px + b.vy * py;

        // 4a. Hull Drag (Surge Resistance)
        // Opposes Surge. Quadratic.
        // F_surge_drag = -sign(vSurge) * C * vSurge^2
        const fSurge = -Math.sign(vSurge) * HULL_DRAG_COEFF * vSurge * vSurge * 2.0;

        // 4b. Keel Lift (Sway Resistance / Leeway)
        // Keel acts like a wing in water.
        // AoA is effectively the leeway angle.
        // Ideally, Keel Force = -Lift(vSway).
        // Linear approx for small angles: F ~ -K * vSway * Speed
        // Or Quadratic: F ~ -sign(vSway) * K * vSway^2?
        // Wing Lift equation: L = 0.5 * Rho * V^2 * Area * Cl(alpha)
        // alpha_keel ~= -vSway / vSurge (approx for small angles)
        // Let's us a robust "Side Drag" that is very high.
        // Ideally, lateral resistance is high.

        // Let's use a strong linear damping for stability + quadratic lookup.
        // F_sway = -C_keel * vSway * |vTotal|?
        // This effectively minimizes sideways slip.

        const fSway = -vSway * Math.abs(vSurge) * KEEL_AC_COEFF * WATER_RHO * 0.005;
        // Note: KEEL_AC_COEFF needs to be high to prevent drift.

        // Apply Drag if moving sideways significantly (stalled keel)
        // Standard "Flat Plate" drag if vSway is high
        const fSwayDrag = -Math.sign(vSway) * vSway * vSway * 500.0;

        // Total Keel/Hull Forces in Boat Frame
        // F_boat_x = fSurge
        // F_boat_y = fSway + fSwayDrag (Combined lateral resistance)

        const F_hull_surge = fSurge;
        const F_hull_sway = fSway + fSwayDrag;

        // Transform back to World Frame
        // F_world = F_surge * HeadingVec + F_sway * PerpVec
        const fxHull = F_hull_surge * hx + F_hull_sway * px;
        const fyHull = F_hull_surge * hy + F_hull_sway * py;


        // --- 5. Rudder Forces ---
        // Rudder is a small foil at the stern.
        // Generates Lift based on local water flow angle.
        // Local Flow = Boat Velocity + Rotation effect.
        // Simplified: Torque based on speed and angle.

        // Speed scaling
        const speedSq = b.vx * b.vx + b.vy * b.vy;
        const speed = Math.sqrt(speedSq);

        // Torque = Force * Distance.
        // Force ~ SpeedSq * sin(RudderAngle).
        // Only works if moving forward!
        // If moving backward, rudder works in reverse logic?
        // Standard signed speed logic works well for simple sims.

        const rudderRad = b.rudderAngle * (Math.PI / 180);
        const turnRate = rudderRad * vSurge * 1.5; // Torque

        // --- 6. Integration ---

        // Check Anchor
        if (b.anchorDropped) {
            b.vx *= 0.9;
            b.vy *= 0.9;
            b.heading += 0; // No turn
        } else {
            // Sum Forces
            const FxTotal = fxSail + fxHull;
            const FyTotal = fySail + fyHull;

            const ax = FxTotal / b.mass;
            const ay = FyTotal / b.mass;

            b.vx += ax * dt;
            b.vy += ay * dt;

            b.heading += turnRate * dt;

            // Normalize Heading
            while (b.heading > Math.PI) b.heading -= Math.PI * 2;
            while (b.heading > Math.PI) b.heading -= Math.PI * 2;
            while (b.heading <= -Math.PI) b.heading += Math.PI * 2;
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;

        b.speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy) / this.KNOTS_TO_MS;
    }
}
