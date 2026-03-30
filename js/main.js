import { Simulation } from './simulation.js';
import { Renderer } from './renderer.js';
import { UIManager } from './ui.js';
import { AudioManager } from './audio.js';
import { Autopilot } from './autopilot.js';

// Main Application Class
class App {
    constructor() {
        this.simulation = new Simulation();
        this.renderer = new Renderer(this.simulation);
        this.ui = new UIManager(this);
        this.audio = new AudioManager(this.simulation);
        this.autopilot = new Autopilot(this.simulation);

        this.timeScale = 1.0;

        this.lastTime = 0;
        this.running = true;
        this.loop = this.loop.bind(this);

        this.init();
        requestAnimationFrame(this.loop);
    }

    init() {
        console.log('Sailing Simulator Initialized');
        // Start the game loop
    }

    loop(currentTime) {
        if (!this.running) return;

        // Cap deltaTime to prevent huge jumps if tab is inactive
        const safeDelta = Math.min((currentTime - this.lastTime) / 1000, 0.1);
        this.lastTime = currentTime;

        const scaledDelta = safeDelta * this.timeScale;

        this.autopilot.update(scaledDelta);
        this.simulation.update(scaledDelta);
        this.renderer.render();
        this.audio.update(scaledDelta);
        this.ui.updateDisplay();

        requestAnimationFrame((time) => this.loop(time));
    }
}

// Start the app when DOM is ready
window.addEventListener('DOMContentLoaded', () => {
    window.app = new App();
});
