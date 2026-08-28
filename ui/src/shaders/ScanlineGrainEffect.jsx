import React, { forwardRef, useMemo } from 'react';
import { Uniform } from 'three';
import { Effect } from 'postprocessing';

const fragmentShader = `
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    // Pure clean output without CRT scanline noise or artificial film grain
    outputColor = inputColor;
}
`;

class ScanlineGrainEffectImpl extends Effect {
    constructor() {
        super('ScanlineGrainEffect', fragmentShader, { uniforms: new Map() });
    }
}

const ScanlineGrainEffect = forwardRef(function ScanlineGrainEffect(props, ref) {
    const effect = useMemo(() => new ScanlineGrainEffectImpl(), []);
    return <primitive ref={ref} object={effect} dispose={null} />;
});

export default ScanlineGrainEffect;
