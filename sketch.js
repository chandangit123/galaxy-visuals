// Ultra 3D Galaxy — p5.js (WEBGL)
// Features: Camera orbit/pan/zoom, additive glow sprites, layered disks,
// mouse gravity/black hole, supernova, Perlin turbulence, FFT/mic reactivity,
// switchable color themes, lightweight nebula background.

let STAR_COUNT = 4000;        // bump to 8000+ if your GPU can handle
let GALAXY_LAYERS = 3;        // disks depth
let stars = [];
let sprite;                   // radial glow used as texture
let yaw = 0, pitch = -0.25;   // camera angles (radians)
let camDist;                  // camera distance
let isPanning = false;
let lastX = 0, lastY = 0;
let blackHole = false;
let supernova = false;
let showNebula = true;
let theme = 1;                // 1..4
let audioEnabled = false;
let mic, fft;

function setup() {
  createCanvas(windowWidth, windowHeight, WEBGL);
  colorMode(HSB, 360, 100, 100, 1);
  noStroke();
  camDist = min(width, height) * 1.6;

  // Create a radial glow sprite
  sprite = createGraphics(64, 64);
  sprite.noStroke();
  for (let r = 32; r > 0; r--) {
    let a = map(r, 32, 0, 0.0, 0.35);
    sprite.fill(255, 255 * a);
    sprite.circle(32, 32, r * 2);
  }

  // Init stars
  for (let i = 0; i < STAR_COUNT; i++) stars.push(makeStar());

  // Audio
  mic = new p5.AudioIn();
  fft = new p5.FFT(0.8, 256);
  fft.setInput(mic);

  // Blend for glow
  blendMode(ADD); // additive makes stars bloom

  // Initial nebula prerender (optional lightweight)
  pixelDensity(1);
}

function makeStar() {
  // pick a layer (inner fast; outer slow)
  const layer = floor(random(GALAXY_LAYERS));
  const layerFactor = 1 + layer * 0.7;

  // radial distribution (denser near center)
  const r = pow(random(), 0.55) * (min(width, height) * 0.48) * layerFactor;
  const theta = random(TWO_PI);
  const z = randomGaussian() * 40 * (layer + 1); // disc thickness

  // base angular velocity varies by radius + layer
  const omega = (0.0006 + random(0.0012)) / (layerFactor * 0.7);

  // size & hue per theme; we store baseHue and modulate later
  const size = random(1.0, 3.0) * (1 + layer * 0.35);
  const baseHue = random(360);

  return {
    r, theta, z, omega, size, baseHue, layer,
    twinkle: random(TWO_PI), // phase for twinkle
  };
}

function draw() {
  // --- background / nebula ---
  if (showNebula) {
    // very cheap nebula: draw a few blended quads with noise-driven alpha
    background(0, 0, 0, 1);
    push();
    resetMatrix(); // draw in screen space
    translate(-width/2, -height/2, 0);
    randomSeed(1);
    for (let i = 0; i < 6; i++) {
      const nx = noise(frameCount*0.004 + i);
      const ny = noise(frameCount*0.004 + 99 + i);
      const x = nx * width, y = ny * height;
      const w = width * random(0.3, 0.6);
      const h = height * random(0.3, 0.6);
      const hue = [
        220 + sin(frameCount*0.01)*20, // blue-ish
        200 + sin(frameCount*0.013)*40,
        25 + sin(frameCount*0.02)*15,  // fire
        120 + sin(frameCount*0.017)*25 // green/aurora
      ][theme-1];
      fill(hue, 40, 25, 0.06);
      rect(x - w/2, y - h/2, w, h);
    }
    pop();
  } else {
    background(0, 0, 0, 1);
  }

  // --- camera transform ---
  push();
  // mouse interactions
  const rotating = mouseIsPressed && !keyIsDown(SHIFT);
  if (rotating) {
    const dx = (mouseX - pmouseX);
    const dy = (mouseY - pmouseY);
    yaw   += dx * 0.005;
    pitch += dy * 0.003;
    pitch = constrain(pitch, -PI/2 + 0.05, PI/2 - 0.05);
  }

  // panning with SHIFT + drag
  if (mouseIsPressed && keyIsDown(SHIFT)) {
    isPanning = true;
  } else if (!mouseIsPressed) {
    isPanning = false;
  }
  if (isPanning) {
    const dx = (mouseX - pmouseX);
    const dy = (mouseY - pmouseY);
    // move the whole scene by adjusting a virtual origin
    translate(dx * 0.6, dy * 0.6, 0);
  }

  // position camera on a sphere
  const cx = camDist * cos(pitch) * cos(yaw);
  const cy = camDist * sin(pitch);
  const cz = camDist * cos(pitch) * sin(yaw);
  camera(cx, cy, cz, 0, 0, 0, 0, 1, 0);

  // slight global rotation for life
  rotateY(frameCount * 0.0006);

  // --- audio reactivity ---
  let bass = 0, treble = 0;
  if (audioEnabled) {
    const spectrum = fft.analyze();
    bass = fft.getEnergy(20, 140) / 255;      // 0..1
    treble = fft.getEnergy(4000, 10000) / 255;
  }

  // black hole strength
  const bhPull = blackHole ? 0.9985 : 0.9998; // collapse vs gentle decay

  // --- render stars ---
  texture(sprite); // use glow sprite for point billboards
  // draw many quads facing camera (simple billboard): use push+translate
  for (let s of stars) {
    // rotate around galactic center
    s.theta += s.omega * (1 + bass * 1.2); // bass speeds orbits

    // supernova expands & regroups
    if (supernova) {
      s.r *= 1.004 + bass * 0.01;
      if (s.r > min(width, height) * 2.2) s.r = random(40, min(width, height) * 0.5);
    } else {
      s.r *= bhPull; // slow drift inward, stronger in black-hole mode
      if (s.r < 10) s.r = random(40, min(width, height) * 0.6);
    }

    // turbulence: subtle Perlin wobble in Z and radius
    const t = frameCount * 0.003 + s.layer * 10;
    const wobble = (noise(s.r*0.002, t) - 0.5) * 2; // -1..1
    const r = s.r + wobble * 6 * (1 + s.layer);
    const z = s.z + (noise(s.z*0.02, t) - 0.5) * 30;

    const x = r * cos(s.theta);
    const y = r * sin(s.theta);

    // color per theme + treble twinkle
    const twinkle = 0.6 + 0.4 * sin(s.twinkle + frameCount*0.15 + s.layer);
    const tw = lerp(0.8, 1.35, treble * 0.9) * twinkle;

    let hue;
    switch (theme) {
      case 1: hue = (s.baseHue + frameCount*0.1) % 360; break;                 // rainbow drift
      case 2: hue = 200 + sin(frameCount*0.01 + s.layer)*20; break;            // blue galaxy
      case 3: hue = 20 + sin(frameCount*0.015 + s.layer)*15; break;            // fire
      case 4: hue = 110 + sin(frameCount*0.012 + s.layer)*35; break;           // aurora
    }
    const bri = 80 + 20 * tw;  // brightness bump on treble
    const sat = (theme === 2 ? 70 : 85);

    push();
    translate(x, y, z);
    // billboard: face camera by undoing camera yaw/pitch
    rotateY(-yaw);
    rotateX(-pitch);

    // draw quad sized by star size + bass pulse
    const size = (s.size + bass * 2.0) * (1.0 + s.layer * 0.12) * (0.8 + tw * 0.2);
    tint(hue, sat, bri, 0.95);
    plane(size * 6, size * 6); // sprite quad
    pop();
  }

  pop();

  // HUD updates
  select('#count')?.html(`${STAR_COUNT.toLocaleString()}`);
  select('#fps')?.html(nf(frameRate(), 2, 0));
}

// --- interactions ---
function mouseWheel(e) {
  camDist += e.delta * 0.8;
  camDist = constrain(camDist, 200, 8000);
}

function keyPressed() {
  if (key === ' ') supernova = !supernova;
  if (key === 'b' || key === 'B') blackHole = !blackHole;
  if (key === 'n' || key === 'N') showNebula = !showNebula;

  if (key === 'm' || key === 'M') toggleMic();

  if (key === '1') theme = 1;
  if (key === '2') theme = 2;
  if (key === '3') theme = 3;
  if (key === '4') theme = 4;
}

async function toggleMic() {
  if (!audioEnabled) {
    try {
      await userStartAudio();
      mic.start(() => { audioEnabled = true; });
    } catch (e) {
      // Mic permission denied or not available
      audioEnabled = false;
      console.warn('Mic not enabled:', e);
    }
  } else {
    mic.stop();
    audioEnabled = false;
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
