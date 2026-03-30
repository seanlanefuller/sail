
export class UIManager {
    constructor(app) {
        this.app = app;
        this.sim = app.simulation; // Shortcut

        // Elements
        this.rudderInput = document.getElementById('rudder-control');
        this.rudderVal = document.getElementById('rudder-val');
        this.sailInput = document.getElementById('sail-control');
        this.sailVal = document.getElementById('sail-val');
        this.furlBtn = document.getElementById('furl-btn');
        this.helpBtn = document.getElementById('help-btn');
        this.closeHelp = document.querySelector('.close-modal');
        this.helpModal = document.getElementById('help-modal');
        this.audioToggle = document.getElementById('audio-toggle');

        // Sim Rate
        this.simRateInput = document.getElementById('sim-rate-control');
        this.simRateVal = document.getElementById('sim-rate-val');

        // Data Displays
        this.dispSpeed = document.getElementById('boat-speed');
        this.dispHeading = document.getElementById('heading');
        this.dispCoords = document.getElementById('coords');
        this.dispTrueWind = document.getElementById('true-wind');
        this.dispAppWind = document.getElementById('app-wind');

        this.setupListeners();
    }

    setupListeners() {
        // Rudder
        this.rudderInput.addEventListener('input', (e) => {
            const val = parseInt(e.target.value);
            this.sim.boat.rudderAngle = val;
            this.rudderVal.textContent = val + '°';
        });

        // Sail
        this.sailInput.addEventListener('input', (e) => {
            const val = parseInt(e.target.value);
            this.sim.boat.sailAngle = val;
            this.sailVal.textContent = val + '°';
        });

        // Anchor
        this.btnAnchor = document.getElementById('btn-anchor');
        if (this.btnAnchor) {
            this.btnAnchor.addEventListener('click', () => {
                this.sim.boat.anchorDropped = !this.sim.boat.anchorDropped;
                this.updateAnchorBtn();
            });
        }

        // Autopilot
        this.btnAutopilot = document.getElementById('btn-autopilot');
        if (this.btnAutopilot) {
            this.btnAutopilot.addEventListener('click', () => {
                const enabled = this.app.autopilot.toggle();
                this.btnAutopilot.textContent = enabled ? "Autopilot: ON" : "Autopilot: Off";
                this.btnAutopilot.classList.toggle('active', enabled);
            });
        }

        // Furl
        this.furlBtn.addEventListener('click', () => {
            if (this.sim.boat.sailState === 'unfurled') {
                this.sim.boat.sailState = 'furled';
                this.furlBtn.textContent = 'Unfurl Sails';
                this.furlBtn.style.backgroundColor = '#4caf50'; // Green for go
            } else {
                this.sim.boat.sailState = 'unfurled';
                this.furlBtn.textContent = 'Furl Sails';
                this.furlBtn.style.backgroundColor = ''; // Revert to default
            }
        });

        // Audio
        this.audioToggle.addEventListener('click', () => {
            this.app.audio.toggleMute();
            if (this.app.audio.isMuted) {
                this.audioToggle.textContent = '🔇';
            } else {
                this.audioToggle.textContent = '🔊';
            }
        });

        // Sim Rate
        if (this.simRateInput) {
            this.simRateInput.addEventListener('input', (e) => {
                const val = parseInt(e.target.value);
                this.app.timeScale = val / 100.0;
                this.simRateVal.textContent = val + '%';
            });
        }

        // Help Modal
        const toggleHelp = () => {
            this.helpModal.classList.toggle('hidden');
        };
        this.helpBtn.addEventListener('click', toggleHelp);
        this.closeHelp.addEventListener('click', toggleHelp);

        // Close if click outside
        window.addEventListener('click', (e) => {
            if (e.target === this.helpModal) {
                toggleHelp();
            }
        });
    }

    updateDisplay() {
        this.dispSpeed.textContent = this.sim.boat.speed.toFixed(1) + ' kn';
        this.dispHeading.textContent = Math.round(this.sim.boat.heading * 180 / Math.PI) + '°';
        this.dispCoords.textContent = `${this.sim.boat.x.toFixed(0)}, ${this.sim.boat.y.toFixed(0)}`;

        // Sync inputs if Autopilot is active
        if (this.app.autopilot && this.app.autopilot.enabled) {
            this.rudderInput.value = Math.round(this.sim.boat.rudderAngle);
            this.rudderVal.textContent = Math.round(this.sim.boat.rudderAngle) + '°';

            this.sailInput.value = Math.round(this.sim.boat.sailAngle);
            this.sailVal.textContent = Math.round(this.sim.boat.sailAngle) + '°';
        }

        // Wind Dir (From)
        let trueDelta = this.sim.wind.direction - Math.PI / 2; // Convert to "From North=0" visual?
        // Sim: 0=Right. North=Up(-PI/2).
        // If WindDir= -PI/2 (North), we want to show "0" or "N".
        // If WindDir= PI/2 (South), we want "180" or "S".
        // Angle From North = (WindDir - (-PI/2)) ? 
        // Let's just show raw deg for now, maybe fix later.

        this.dispTrueWind.textContent = this.sim.wind.speed.toFixed(1) + ' kn';

        this.dispAppWind.textContent = this.sim.boat.appWindSpeed.toFixed(1) + ' kn';

        // App Wind Angle relative to Boat Bow?
        // Useful for sailing.
        let appRel = this.sim.boat.appWindAngle - this.sim.boat.heading;
        // Normalize
        while (appRel <= -Math.PI) appRel += Math.PI * 2;
        while (appRel > Math.PI) appRel -= Math.PI * 2;
        let appRelDeg = Math.round(appRel * 180 / Math.PI);
        this.dispAppWind.textContent += ` (${Math.abs(appRelDeg)}° ${appRelDeg > 0 ? 'Stbd' : 'Port'})`;

        this.updateAnchorBtn();
    }

    updateAnchorBtn() {
        if (this.btnAnchor) {
            if (this.sim.boat.anchorDropped) {
                this.btnAnchor.textContent = "Weigh Anchor";
                this.btnAnchor.classList.add('active');
            } else {
                this.btnAnchor.textContent = "Drop Anchor";
                this.btnAnchor.classList.remove('active');
            }
        }
    }
}
