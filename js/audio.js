
export class AudioManager {
    constructor(simulation) {
        this.sim = simulation;
        this.ctx = null;
        this.windNode = null;
        this.gainNode = null;
        this.isInit = false;
        this.isMuted = true;
    }

    init() {
        if (this.isInit) return;

        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioContext();

        // Create Noise Buffer
        const bufferSize = this.ctx.sampleRate * 2; // 2 seconds
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < bufferSize; i++) {
            // White noise
            data[i] = Math.random() * 2 - 1;
        }

        this.windBuffer = buffer;

        // Create Nodes
        this.windSource = this.ctx.createBufferSource();
        this.windSource.buffer = this.windBuffer;
        this.windSource.loop = true;

        this.filter = this.ctx.createBiquadFilter();
        this.filter.type = 'lowpass';
        this.filter.frequency.value = 400;

        this.gainNode = this.ctx.createGain();
        this.gainNode.gain.value = 0;

        // Graph
        this.windSource.connect(this.filter);
        this.filter.connect(this.gainNode);
        this.gainNode.connect(this.ctx.destination);

        this.windSource.start();
        this.isInit = true;
        this.isMuted = false;

        console.log("Audio Initialized");
    }

    toggleMute() {
        if (!this.isInit) {
            this.init();
            return;
        }

        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }

        this.isMuted = !this.isMuted;
        if (this.isMuted) {
            this.gainNode.disconnect(this.ctx.destination);
        } else {
            this.gainNode.connect(this.ctx.destination);
        }
    }

    update(dt) {
        if (!this.isInit || this.isMuted) return;

        // Map wind speed to volume and frequency
        const speed = this.sim.wind.speed; // knots

        // Volume: 0 to 1
        // Base wind noise + Gusts
        // 0-30 knots range
        let normSpeed = Math.min(speed / 30, 1.0);

        // Non-linear volume curve
        const targetVol = normSpeed * normSpeed * 0.8;

        // Frequency: Filter cutoff. Higher speed = more high freq content (whistling)
        // 100Hz (rumble) to 800Hz (whoosh)
        const targetFreq = 100 + (normSpeed * 1000);

        // Q factor (resonance) can increase with speed to simulate 'whistling'
        const targetQ = normSpeed * 5;

        // Smooth transitions
        const time = this.ctx.currentTime;
        this.gainNode.gain.setTargetAtTime(targetVol, time, 0.1);
        this.filter.frequency.setTargetAtTime(targetFreq, time, 0.1);
        this.filter.Q.setTargetAtTime(targetQ, time, 0.1);
    }
}
