export class Autopilot {
    constructor(simulation) {
        this.sim = simulation;
        this.enabled = false;

        // Waypoints (West <-> East)
        this.waypoints = [
            { x: -800, y: 0 },
            { x: 800, y: 0 }
        ];
        this.currentWP = 0; // Index of target
        this.threshold = 100; // Distance to switch

        // Tacking State
        this.tackState = 'direct'; // 'direct', 'port', 'starboard'
        this.tackTimer = 0;
        this.tackDuration = 5; // Seconds to hold a tack minimum
    }

    toggle() {
        this.enabled = !this.enabled;
        this.tackState = 'direct'; // Reset
        return this.enabled;
    }

    update(dt) {
        if (!this.enabled) return;

        const b = this.sim.boat;

        // Define Dynamic Bounds based on Screen Width
        // World coordinates are centered at 0,0.
        // Screen width is roughly the world width if no zoom.
        // Let's use window.innerWidth.
        const halfWidth = window.innerWidth / 2;

        // Safety margin from edge (e.g. 50px)
        const margin = 50;
        const boundLimit = halfWidth - margin;

        // Waypoints should be well inside the water (e.g. 300px from edge, or 25% in)
        // Ensure they are at least 150px from edge.
        const wpX = Math.max(100, halfWidth - 300);

        // Update Waypoints (Dynamic in case of resize)
        this.waypoints[0].x = -wpX;
        this.waypoints[1].x = wpX;

        // 0. Hard Bounds Check (Force Turnaround)
        // If we are too far out, force heading towards center (0,0)
        // Map is +/- 1000 width.
        if (Math.abs(b.x) > boundLimit) {
            // We are off the map edge!
            // Force target to be the OTHER waypoint (or just center)
            // If b.x > 900, we should go to x = -800.
            // If b.x < -900, we should go to x = 800.

            // Check if current target is "behind" us or we are moving away?
            // Just force switch waypoint to the one that is "inbound".

            const currentTargetForBounds = this.waypoints[this.currentWP]; // Use a temporary target for this check
            if (b.x > boundLimit && currentTargetForBounds.x > 0) {
                // We are at Right Edge and Target is Right. Wrong!
                this.currentWP = 0; // Go Left
                console.log("Autopilot: Hit Right Wall. Going Left.");
            } else if (b.x < -boundLimit && currentTargetForBounds.x < 0) {
                // We are at Left Edge and Target is Left. Wrong!
                this.currentWP = 1; // Go Right
                console.log("Autopilot: Hit Left Wall. Going Right.");
            }
        }

        // Update Target logic
        const currentTarget = this.waypoints[this.currentWP];
        const dx = currentTarget.x - b.x;
        const dy = currentTarget.y - b.y;
        const distSq = dx * dx + dy * dy;

        // 1. Navigation (Switch WP if close or passed)
        // Vector to target
        // Boat Velocity Vector
        // If Dot(ToTarget, Velocity) < 0, we are moving AWAY from target.
        const dot = dx * b.vx + dy * b.vy;

        if (distSq < this.threshold * this.threshold || (distSq < 90000 && dot < 0)) {
            // Check if we are at bounds limit though?
            // If we are at limit, we already switched?

            // Standard check
            console.log("Autopilot: Reached/Passed waypoint. Switching.");
            this.currentWP = (this.currentWP + 1) % this.waypoints.length;
            this.tackState = 'direct'; // Reset tack on new leg
            this.tackTimer = 0;
            return;
        }

        // 2. Steering Logic
        // Desired Heading to Target
        let desiredHeading = Math.atan2(dy, dx);

        // OBSTACLE AVOIDANCE
        // Scan for obstacles (Buoys, AI Boats)
        // Simple "force field" or "whisker" approach.
        // Let's use a "repulsion" vector adds to desired heading.

        let avoidX = 0;
        let avoidY = 0;

        const scanRadius = 150; // Look ahead

        // Buoys
        for (const o of this.sim.buoys) {
            const odx = b.x - o.x;
            const ody = b.y - o.y;
            const odistSq = odx * odx + ody * ody;

            if (odistSq < scanRadius * scanRadius) {
                // Too close!
                // Add repulsion vector away from obstacle
                const dist = Math.sqrt(odistSq);
                // Stronger as we get closer
                const strength = (scanRadius - dist) / scanRadius;
                avoidX += (odx / dist) * strength * 5.0; // Weight
                avoidY += (ody / dist) * strength * 5.0;
            }
        }

        // AI Boats
        for (const o of this.sim.aiBoats) {
            const odx = b.x - o.x;
            const ody = b.y - o.y;
            const odistSq = odx * odx + ody * ody;

            if (odistSq < scanRadius * scanRadius) {
                const dist = Math.sqrt(odistSq);
                const strength = (scanRadius - dist) / scanRadius;
                avoidX += (odx / dist) * strength * 6.0; // Higher weight for boats
                avoidY += (ody / dist) * strength * 6.0;
            }
        }

        // Apply avoidance to desired heading
        if (avoidX !== 0 || avoidY !== 0) {
            // We have an avoidance vector.
            // Current desired vector (normalized)
            let tx = Math.cos(desiredHeading);
            let ty = Math.sin(desiredHeading);

            // Mix
            tx += avoidX;
            ty += avoidY;

            desiredHeading = Math.atan2(ty, tx);
        }

        // Wind Awareness
        // Wind comes FROM 'sim.wind.direction'
        // No-Go Zone is +/- 45 deg from Wind Origin.
        // Wind Origin is wind.direction.
        // If desiredHeading is close to wind.direction?
        // Actually, wind direction (from North) = -PI/2 in our math logic?
        // Wait, sim.wind.direction is in Radians.
        // In sim: `const wx = -Math.sin(this.wind.direction) * windSpeedMs;`

        // Let's use Boat's Apparent Wind for local decisions,
        // but for route planning we need True Wind.
        // True Wind From Angle:
        let windFrom = this.sim.wind.direction;

        // Normalize Angles
        const normalize = (a) => {
            return a - (2 * Math.PI) * Math.floor((a + Math.PI) / (2 * Math.PI));
        };

        let diff = normalize(desiredHeading - windFrom);

        // No-Go Zone: +/- 45 deg (0.78 rad) -> Widen to ~60 deg (1.0 rad) to keep speed
        const noGo = 1.0;

        // Update Tack Timer
        if (this.tackTimer > 0) this.tackTimer -= dt;

        // Stall Detection
        // If speed is very low and we are in the No-Go zone, we are stuck.
        const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        const inIrons = Math.abs(diff) < noGo;

        if (inIrons && speed < 0.5) {
            // STUCK! Force Bear Away.
            // Turn perpendicular to wind to gain speed.
            // Which way? The way we are already pointing if possible?
            // Or the way of our target?

            // If Diff > 0, we are to the Left of Wind. Bear Away to Left (Postive).
            // Desired = Wind + PI/2.
            if (diff > 0) {
                desiredHeading = normalize(windFrom + Math.PI / 2);
                this.tackState = 'port';
            } else {
                desiredHeading = normalize(windFrom - Math.PI / 2);
                this.tackState = 'starboard';
            }
            this.tackTimer = 2.0; // Force for 2 seconds
            console.log("Autopilot: Stuck in irons! Bearing away.");
        }
        else if (Math.abs(diff) < noGo) {
            // We need to tack (Standard Logic)
            // We need to tack.
            // If we are already in a tack state, stay in it?

            if (this.tackState === 'direct' || this.tackTimer <= 0) {
                // Decide new tack
                // Should we tack Port or Starboard?
                // Choose the one that minimizes error to target OR flip-flop?

                // If we were direct, pick best side.
                // If we were tacked, maybe switch (beat)?

                // Simple Beating Logic:
                // Sail on one tack until we are "too far" from centerline to target?
                // Or just timer based?

                // Let's use Cross Track Error (XTE) or just timer.
                // Timer is robust. Sail 10 seconds on one tack, then switch?

                if (this.tackState === 'direct') {
                    // Pick initial side based on current heading
                    if (diff > 0) this.tackState = 'port'; // Bear away positive
                    else this.tackState = 'starboard';
                    this.tackTimer = 10 + Math.random() * 5;
                } else {
                    // Switch tacks
                    if (this.tackState === 'port') this.tackState = 'starboard';
                    else this.tackState = 'port';
                    this.tackTimer = 15 + Math.random() * 10;
                }
            }

            // Apply Tack State
            if (this.tackState === 'port') {
                desiredHeading = normalize(windFrom + noGo);
            } else {
                desiredHeading = normalize(windFrom - noGo);
            }
        } else {
            this.tackState = 'direct';
            this.tackTimer = 0;
        }

        // Calculate Rudder Angle to achieve Desired Heading
        // Boat Heading
        let headingErr = normalize(desiredHeading - b.heading);

        // P-Controller for Rudder
        // error range -PI to PI.
        // Rudder range -45 to 45 (deg).
        // Gain
        let Kp = 150; // Increased Gain for sharper turns

        // Damping? (Derivative term) can help overshoot.
        // But simple P is often enough for Boat.

        let rudderCmd = headingErr * (180 / Math.PI) * 2.0; // Direct Degree map?
        // Max rudder 45 deg.
        // If error is 1 rad (57 deg), we want full rudder (45).
        // 57 * 2 = 114. Clamped to 45. Good.

        // Clamp
        if (rudderCmd > 45) rudderCmd = 45;
        if (rudderCmd < -45) rudderCmd = -45;

        b.rudderAngle = rudderCmd;

        // 3. Sail Trim Logic
        // Trim based on Apparent Wind Angle
        // Sail Angle (0 to 90) = Sheet Limit.
        // 0 = Tight (Centerline), 90 = Loose.
        // Optimal: roughly 1/2 of Apparent Wind Angle.

        let appWindAngle = b.appWindAngle; // Global math angle
        let boatHeading = b.heading;
        // let windRel = normalize(appWindAngle - boatHeading); // Not used in final logic

        // We want absolute angle from bow (0)
        // windRel is angle wind is coming FROM relative to boat heading?
        // Wait, appWindAngle is vector angle.
        // If Sailing North (heading -PI/2), Wind from North (-PI/2).
        // appWindAngle = PI/2 (Flow towards South)?
        // Sim: `appWindAngle = Math.atan2(appWindY, appWindX);` (Flow direction)

        // Wind coming FROM: appWindAngle - PI.
        // Relation to Heading:
        let windComingFrom = normalize(appWindAngle + Math.PI);
        let angleOffBow = Math.abs(normalize(windComingFrom - boatHeading));

        // AngleOffBow: 0 (Head to wind), PI (Stern to wind).

        // Sail Setting:
        // If 0 (Irons) -> 0 (Pull in, doesn't matter)
        // If 45 (Close Hauled) -> 0 or slightly out?
        // Sim logic: `boomAngle = -Math.sign(windRelBoat) * limit;`
        // If we set limit=0, boom is pinned to center. Good for Irons? No, flapping.
        // Actually for close hauled we want sail tight (~0-10 deg).
        // For Reach (90 deg), we want sail ~45 deg.
        // For Run (180 deg), we want sail ~90 deg.
        // Linear mapping: Sail = AngleOffBow * 0.5;

        // Tweaked trim:
        // Ideally: Sail = AngleOffBow / 2.

        let sailCmd = angleOffBow * 0.5 * (180 / Math.PI); // Convert result to Degrees

        // Clamp
        if (sailCmd < 0) sailCmd = 0;
        if (sailCmd > 90) sailCmd = 90;

        b.sailAngle = sailCmd;
    }
}
