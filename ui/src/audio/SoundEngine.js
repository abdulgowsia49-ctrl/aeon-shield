/**
 * Project Aeon-Shield — Procedural Web Audio Synthesizer
 *
 * Implements 60Hz electrical hums, hover clicks, mechanical ticks,
 * FM synthesis shock alarms, and audio gate initialization.
 */

class SoundEngine {
    constructor() {
        this.ctx = null;
        this.initialized = false;
        this.isMuted = false;
        this.masterGain = null;

        // 60Hz Substation Hum Nodes
        this.humOsc1 = null;
        this.humOsc2 = null;
        this.humGain = null;
        this.lfoOsc = null;

        // Alarm Nodes
        this.alarmActive = false;
        this.alarmTimer = null;
    }

    init() {
        if (this.initialized) return;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioCtx();

            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : 0.4, this.ctx.currentTime);
            this.masterGain.connect(this.ctx.destination);

            this._setupSubstationHum();
            this.initialized = true;
        } catch (e) {
            console.warn('Web Audio API not supported or blocked', e);
        }
    }

    resume() {
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
        if (!this.initialized) {
            this.init();
        }
        this.playGatePowerUp();
    }

    toggleMute() {
        this.isMuted = !this.isMuted;
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : 0.4, this.ctx.currentTime);
        }
        return this.isMuted;
    }

    /* ----------------------------------------------------------------
     * 60Hz Substation Electrical Hum
     * ---------------------------------------------------------------- */
    _setupSubstationHum() {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        // 60 Hz fundamental oscillator
        this.humOsc1 = this.ctx.createOscillator();
        this.humOsc1.type = 'sawtooth';
        this.humOsc1.frequency.setValueAtTime(60, now);

        // 120 Hz 2nd harmonic
        this.humOsc2 = this.ctx.createOscillator();
        this.humOsc2.type = 'sine';
        this.humOsc2.frequency.setValueAtTime(120, now);

        // Lowpass filter to dampen harshness
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(240, now);

        // LFO for subtle amplitude pulse
        this.lfoOsc = this.ctx.createOscillator();
        this.lfoOsc.type = 'sine';
        this.lfoOsc.frequency.setValueAtTime(0.5, now);

        const lfoGain = this.ctx.createGain();
        lfoGain.gain.setValueAtTime(0.05, now);

        this.humGain = this.ctx.createGain();
        this.humGain.gain.setValueAtTime(0.08, now);

        // Connect LFO to hum gain
        this.lfoOsc.connect(lfoGain);
        lfoGain.connect(this.humGain.gain);

        this.humOsc1.connect(filter);
        this.humOsc2.connect(filter);
        filter.connect(this.humGain);
        this.humGain.connect(this.masterGain);

        this.humOsc1.start(now);
        this.humOsc2.start(now);
        this.lfoOsc.start(now);
    }

    setSubstationHumIntensity(intensity = 1.0) {
        if (this.humGain && this.ctx) {
            const target = Math.max(0.02, Math.min(0.2, 0.08 * intensity));
            this.humGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.1);
        }
    }

    /* ----------------------------------------------------------------
     * Interactive Sound FX
     * ---------------------------------------------------------------- */

    // High frequency UI hover click
    playHover() {
        if (!this.ctx || this.isMuted) return;
        try {
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(1600, now);
            osc.frequency.exponentialRampToValueAtTime(3200, now + 0.02);

            gain.gain.setValueAtTime(0.05, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);

            osc.connect(gain);
            gain.connect(this.masterGain);

            osc.start(now);
            osc.stop(now + 0.02);
        } catch (e) { }
    }

    // Heavy mechanical cyber tick
    playMechanicalTick() {
        if (!this.ctx || this.isMuted) return;
        try {
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            const filter = this.ctx.createBiquadFilter();

            osc.type = 'square';
            osc.frequency.setValueAtTime(350, now);
            osc.frequency.exponentialRampToValueAtTime(80, now + 0.04);

            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(800, now);

            gain.gain.setValueAtTime(0.12, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this.masterGain);

            osc.start(now);
            osc.stop(now + 0.04);
        } catch (e) { }
    }

    // Sub-bass FM synthesis shock alarm for grid spike / cavitation
    playAlarmSpike() {
        if (!this.ctx || this.isMuted) return;
        try {
            const now = this.ctx.currentTime;

            // Carrier
            const carrier = this.ctx.createOscillator();
            carrier.type = 'sawtooth';
            carrier.frequency.setValueAtTime(110, now);
            carrier.frequency.exponentialRampToValueAtTime(55, now + 0.6);

            // Modulator
            const modulator = this.ctx.createOscillator();
            modulator.type = 'sine';
            modulator.frequency.setValueAtTime(40, now);

            const modGain = this.ctx.createGain();
            modGain.gain.setValueAtTime(120, now);
            modulator.connect(modGain);
            modGain.connect(carrier.frequency);

            const mainGain = this.ctx.createGain();
            mainGain.gain.setValueAtTime(0.25, now);
            mainGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);

            carrier.connect(mainGain);
            mainGain.connect(this.masterGain);

            modulator.start(now);
            carrier.start(now);
            modulator.stop(now + 0.6);
            carrier.stop(now + 0.6);
        } catch (e) { }
    }

    // Immersive power-up sweep sequence upon system gate entry
    playGatePowerUp() {
        if (!this.ctx || this.isMuted) return;
        try {
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(80, now);
            osc.frequency.exponentialRampToValueAtTime(880, now + 1.2);

            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(0.2, now + 0.8);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);

            osc.connect(gain);
            gain.connect(this.masterGain);

            osc.start(now);
            osc.stop(now + 1.4);
        } catch (e) { }
    }
}

export const soundEngine = new SoundEngine();
export default soundEngine;
