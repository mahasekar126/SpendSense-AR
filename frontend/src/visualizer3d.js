/**
 * SpendSense AR - Shared 3D Visualization & Live Camera Overlay Component
 * 
 * CORE ARCHITECTURE:
 * Renders interactive Three.js 3D objects DIRECTLY OVER THE LIVE CAMERA FEED.
 * The live camera view remains visible in the background with zero opacity masking.
 * 
 * Modules Supported:
 * 1. Module 1: Dedicated 3D QR Risk Detection Object
 *    - Visually communicative 3D security artifact (Biometric Shield, Caution Radar, Hazard Core)
 *    - Animated concentric radar/gyro rings, floating particle clouds, pulsing alert states
 *    - Integrated 3D holographic risk card displaying risk level, score, structural indicators & action
 *    - Fully inspectable in 3D from all angles
 * 
 * 2. Module 2: Category-Specific 3D Budget Impact Objects
 *    - Separate premium 3D models for Food & Dining, Shopping, Travel, Entertainment,
 *      Healthcare, Education, Utilities, Groceries, and General / Treasury
 *    - Dynamic category transitions when the user switches categories or scans different items
 *    - Authoritative 3D Purchase Impact Card displaying CURRENT purchase amount (never cumulative spending),
 *      remaining budget after purchase, budget utilization %, and status (Within Budget / Budget Limit Exceeded)
 *    - Floating camera HUD with synchronized financial metrics
 * 
 * Guarantees:
 * - Transparent WebGL canvas overlaid directly onto the live camera stream.
 * - Desktop / Unsupported: Honest label "3D Camera Overlay Preview — AR tracking unavailable on this device".
 * - WebXR Supported (Android ARCore): Real-world surface hit-testing and placement reticle.
 * - In-place live updates when scan results or categories change without stopping camera.
 */

import * as THREE from 'three';
import { formatCurrency, escapeHtml } from './state.js';

/**
 * Checks if WebXR immersive-ar session is supported.
 */
export async function checkWebXRSupport() {
  if (typeof navigator !== 'undefined' && 'xr' in navigator && navigator.xr?.isSessionSupported) {
    try {
      return await navigator.xr.isSessionSupported('immersive-ar');
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Helper to dispose geometry and materials recursively.
 */
function disposeHierarchy(obj) {
  obj.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else {
        child.material.dispose();
      }
    }
  });
}

/**
 * Creates an animated particle cloud.
 */
function createParticleCloud(count, colorHex, radius = 0.8) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos((Math.random() * 2) - 1);
    const r = radius * (0.6 + Math.random() * 0.5);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: colorHex,
    size: 0.045,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending
  });
  return new THREE.Points(geo, mat);
}

/**
 * Builds a dedicated 3D object specifically communicating QR Security Risk.
 * 
 * Visual states:
 * - Low Risk (Emerald): Biometric Security Shield + Glowing Key Core + Dual Orbit Rings + Green Particle Aura
 * - Suspicious (Amber): Warning Radar Prism + Caution Spikes + Counter-Rotating Sweeper Rings + Amber Alerts
 * - High Risk (Crimson): Hazard Quarantine Core + Sharp Angular Spikes + 3 Barrier Rings + Danger Particle Storm
 */
export function buildQRRisk3DObject(riskClassification, themeColorHex) {
  const group = new THREE.Group();
  const isHigh = riskClassification === 'High Risk' || riskClassification === 'HIGH';
  const isCaution = riskClassification === 'Suspicious' || riskClassification === 'CAUTION';

  if (isHigh) {
    // 1. High Risk: Crimson Hazard Spire & Biohazard Quarantine Core
    const coreGeo = new THREE.DodecahedronGeometry(0.42, 0);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.8,
      roughness: 0.15,
      metalness: 0.85
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    group.add(core);

    // Hazard spikes projecting outward
    const spikeGeo = new THREE.ConeGeometry(0.08, 0.35, 8);
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.9, roughness: 0.1 });
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(spikeGeo, spikeMat);
      const angle = (i / 6) * Math.PI * 2;
      sp.position.set(Math.cos(angle) * 0.45, Math.sin(angle) * 0.45, 0);
      sp.rotation.z = angle - Math.PI / 2;
      group.add(sp);
    }

    // 3 counter-rotating containment barrier rings
    const ringGeo = new THREE.TorusGeometry(0.75, 0.02, 16, 64);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xef4444, wireframe: true });
    const r1 = new THREE.Mesh(ringGeo, ringMat);
    const r2 = new THREE.Mesh(ringGeo, ringMat);
    r2.rotation.x = Math.PI / 3;
    const r3 = new THREE.Mesh(ringGeo, ringMat);
    r3.rotation.y = Math.PI / 3;
    group.add(r1);
    group.add(r2);
    group.add(r3);

    // Hazard particle storm
    const particles = createParticleCloud(45, 0xfca5a5, 0.85);
    group.add(particles);

    group.userData = { core, r1, r2, r3, particles, pulseSpeed: 4.5, type: 'high' };

  } else if (isCaution) {
    // 2. Suspicious: Amber Warning Beacon & Radar Sweeper
    const prismGeo = new THREE.OctahedronGeometry(0.4, 0);
    const prismMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.5,
      roughness: 0.2,
      metalness: 0.8
    });
    const core = new THREE.Mesh(prismGeo, prismMat);
    group.add(core);

    // Eccentric radar rings
    const ringGeo = new THREE.TorusGeometry(0.7, 0.02, 16, 56);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, wireframe: true });
    const r1 = new THREE.Mesh(ringGeo, ringMat);
    const r2 = new THREE.Mesh(ringGeo, ringMat);
    r2.rotation.x = Math.PI / 4;
    r2.rotation.y = Math.PI / 4;
    group.add(r1);
    group.add(r2);

    const particles = createParticleCloud(35, 0xfde68a, 0.8);
    group.add(particles);

    group.userData = { core, r1, r2, particles, pulseSpeed: 2.5, type: 'caution' };

  } else {
    // 3. Low Risk: Emerald Biometric Security Shield & Padlock Core
    const shieldShape = new THREE.Shape();
    shieldShape.moveTo(0, 0.45);
    shieldShape.lineTo(0.35, 0.35);
    shieldShape.lineTo(0.32, -0.15);
    shieldShape.lineTo(0, -0.45);
    shieldShape.lineTo(-0.32, -0.15);
    shieldShape.lineTo(-0.35, 0.35);
    shieldShape.closePath();

    const extrudeSettings = { depth: 0.06, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.02, bevelThickness: 0.02 };
    const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, extrudeSettings);
    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.4,
      roughness: 0.2,
      metalness: 0.75
    });
    const core = new THREE.Mesh(shieldGeo, shieldMat);
    core.position.z = -0.03;
    group.add(core);

    // Central glowing biometric padlock ring
    const lockRingGeo = new THREE.TorusGeometry(0.12, 0.03, 16, 24);
    const lockMat = new THREE.MeshStandardMaterial({ color: 0x34d399, metalness: 0.9, roughness: 0.1 });
    const lockRing = new THREE.Mesh(lockRingGeo, lockMat);
    lockRing.position.set(0, 0.05, 0.06);
    group.add(lockRing);

    // Concentric emerald orbit rings
    const ringGeo = new THREE.TorusGeometry(0.72, 0.018, 16, 64);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x10b981, wireframe: true });
    const r1 = new THREE.Mesh(ringGeo, ringMat);
    const r2 = new THREE.Mesh(ringGeo, ringMat);
    r2.rotation.x = Math.PI / 2;
    group.add(r1);
    group.add(r2);

    const particles = createParticleCloud(35, 0xa7f3d0, 0.8);
    group.add(particles);

    group.userData = { core, lockRing, r1, r2, particles, pulseSpeed: 1.2, type: 'low' };
  }

  return group;
}

/**
 * Builds category-specific 3D objects for purchase budget impact.
 * 
 * Supports high-detail miniature 3D scenes:
 * - Groceries: Miniature shopping basket containing recognisable fruits (red apple with stem/leaf,
 *   citrus orange, purple grapes), vegetables (crisp carrot with foliage), and grocery products
 *   (dairy milk carton with gable roof & cap, artisan baguette).
 * - Food & Dining: Plated gourmet meal on ceramic plate with gold rim, seared steak with grill marks,
 *   roasted potato cubes, broccoli florets, polished silverware, and tilted golden cloche dome with steam curls.
 * - Shopping: Luxury boutique shopping bag with arched rope handles, golden grommets, billowing folded
 *   champagne tissue, hanging designer tag, and orbiting sparkling diamond gemstones.
 * - Travel & Transportation: Detailed commercial jet airliner with delta wings, winglets, twin turbofan
 *   engines, cockpit glass, accompanied by a rotating miniature globe with continental meridians & contrails.
 * - Entertainment: Director's cinematic clapperboard with striped clapper arm, vintage 35mm metallic film
 *   reel with winding film strip, and curved cinema screen with glowing neon frame.
 * - Healthcare: Compact first-aid medical kit box with handle, dual metallic latches, prominent embossed
 *   3D medical cross, pulsing vital heart jewel, and DNA orbit rings.
 * - Education: Stack of 3 academic hardcover books (burgundy, sapphire blue with ribbon bookmark, emerald)
 *   topped with a graduation mortarboard cap, center golden button, and draped swinging tassel.
 * - Utilities & Bills: Rugged electric/energy utility meter casing with glass dome, glowing digital LCD
 *   readout panel, aluminum rotating disc, conduit terminals, and 3D extruded lightning bolt symbol.
 * - General: Polished financial sovereign token with reeded coin rim, inner relief ring, embossed 3D ₹
 *   Indian Rupee currency glyph on both faces, celestial halo, and golden coin dust.
 */
export function buildCategory3DObject(categoryName, themeColorHex = 0x38bdf8) {
  const group = new THREE.Group();
  const cat = (categoryName || '').toLowerCase();

  if (cat.includes('food') || cat.includes('dining') || cat.includes('restaurant') || cat.includes('cafe')) {
    // 1. Food & Dining: Plated gourmet meal with cloche and polished silverware
    // Ceramic dining plate with raised rim & gold inner line
    const plateGeo = new THREE.CylinderGeometry(0.64, 0.54, 0.04, 40);
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.12, metalness: 0.05 });
    const plate = new THREE.Mesh(plateGeo, plateMat);
    group.add(plate);

    const plateRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.60, 0.025, 16, 40),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.15 })
    );
    plateRim.rotation.x = Math.PI / 2;
    plateRim.position.y = 0.02;
    group.add(plateRim);

    const goldInlay = new THREE.Mesh(
      new THREE.TorusGeometry(0.50, 0.01, 16, 40),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.2, metalness: 0.9 })
    );
    goldInlay.rotation.x = Math.PI / 2;
    goldInlay.position.y = 0.022;
    group.add(goldInlay);

    // Gourmet Plated Entrée: Seared steak filet with caramelized glaze & grill marks
    const steakGeo = new THREE.BoxGeometry(0.32, 0.07, 0.22);
    const steakMat = new THREE.MeshStandardMaterial({ color: 0x5c2c16, roughness: 0.45, metalness: 0.1 });
    const steak = new THREE.Mesh(steakGeo, steakMat);
    steak.position.set(-0.06, 0.05, 0.02);
    steak.rotation.y = 0.2;
    group.add(steak);

    // Grill marks on steak
    const grillMat = new THREE.MeshStandardMaterial({ color: 0x271107, roughness: 0.7 });
    for (let g = -0.10; g <= 0.10; g += 0.07) {
      const gMark = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.008, 0.20), grillMat);
      gMark.position.set(-0.06 + g, 0.088, 0.02);
      gMark.rotation.y = 0.4;
      group.add(gMark);
    }

    // Side garnish: Herb-roasted golden potato cubes
    const potatoMat = new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.55 });
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), potatoMat);
    p1.position.set(0.18, 0.06, -0.06);
    p1.rotation.set(0.1, 0.4, 0.2);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.075), potatoMat);
    p2.position.set(0.16, 0.06, 0.08);
    p2.rotation.set(0.3, -0.2, 0.1);
    group.add(p1, p2);

    // Steamed vibrant broccoli florets
    const vegMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.7 });
    const veg1 = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 12), vegMat);
    veg1.position.set(0.04, 0.07, -0.16);
    const veg2 = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), vegMat);
    veg2.position.set(-0.12, 0.06, -0.18);
    group.add(veg1, veg2);

    // Polished Silverware (Fork on left, Knife on right)
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.12, metalness: 0.95 });
    const forkHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.44, 12), silverMat);
    forkHandle.rotation.x = Math.PI / 2;
    forkHandle.position.set(-0.46, 0.02, 0);
    const forkHead = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.08), silverMat);
    forkHead.position.set(-0.46, 0.02, -0.24);
    group.add(forkHandle, forkHead);

    const knifeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.44, 12), silverMat);
    knifeHandle.rotation.x = Math.PI / 2;
    knifeHandle.position.set(0.46, 0.02, 0);
    const knifeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, 0.16), silverMat);
    knifeBlade.position.set(0.46, 0.02, -0.26);
    group.add(knifeHandle, knifeBlade);

    // Hovering Golden Cloche Bell (tilted gracefully to reveal the gourmet meal)
    const domeGeo = new THREE.SphereGeometry(0.42, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    const domeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.15, metalness: 0.88 });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.set(0, 0.28, -0.10);
    dome.rotation.x = -0.32;
    const clocheHandle = new THREE.Mesh(
      new THREE.TorusGeometry(0.07, 0.018, 16, 24),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.2, metalness: 0.9 })
    );
    clocheHandle.position.set(0, 0.44, 0);
    clocheHandle.rotation.x = Math.PI / 2;
    dome.add(clocheHandle);
    group.add(dome);

    // Golden halo & rising aromatic steam
    const haloGeo = new THREE.TorusGeometry(0.72, 0.015, 16, 48);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, wireframe: true });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.25;
    group.add(halo);

    const steam = createParticleCloud(26, 0xfde68a, 0.65);
    steam.position.y = 0.32;
    group.add(steam);
    group.userData = { halo, steam, type: 'food' };

  } else if (cat.includes('shop') || cat.includes('cloth') || cat.includes('apparel') || cat.includes('retail')) {
    // 2. Shopping: Premium Boutique Bag with Arched Handles, Tissue & Orbiting Gems
    const bagGroup = new THREE.Group();

    // Bag body: Satin-finish luxury tote bag in deep royal violet / indigo
    const bagMat = new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.26, metalness: 0.22 });
    const bagMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.78, 0.38), bagMat);
    bagGroup.add(bagMesh);

    // Golden embossed emblem badge on front
    const emblem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.10, 0),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.9 })
    );
    emblem.position.set(0, 0.05, 0.20);
    emblem.scale.set(1.0, 1.2, 0.2);
    bagGroup.add(emblem);

    // Metallic gold eyelets / grommets for handles
    const grommetMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.15, metalness: 0.95 });
    const grommetPositions = [
      [-0.18, 0.35, 0.195], [0.18, 0.35, 0.195],
      [-0.18, 0.35, -0.195], [0.18, 0.35, -0.195]
    ];
    grommetPositions.forEach(([gx, gy, gz]) => {
      const grommet = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.008, 12, 16), grommetMat);
      grommet.position.set(gx, gy, gz);
      bagGroup.add(grommet);
    });

    // Arched rope/leather handles
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.4, metalness: 0.3 });
    const handleFront = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 16, 32, Math.PI), ropeMat);
    handleFront.position.set(0, 0.36, 0.195);
    const handleBack = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 16, 32, Math.PI), ropeMat);
    handleBack.position.set(0, 0.36, -0.195);
    bagGroup.add(handleFront, handleBack);

    // Billowing folded boutique tissue paper from the open top
    const tissueMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55, side: THREE.DoubleSide });
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.01), tissueMat);
    t1.position.set(-0.12, 0.44, 0.02);
    t1.rotation.set(0.2, 0.3, -0.3);
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.20, 0.01), tissueMat);
    t2.position.set(0.10, 0.46, -0.02);
    t2.rotation.set(-0.2, -0.4, 0.35);
    bagGroup.add(t1, t2);

    // Hanging luxury discount / brand tag
    const tagGroup = new THREE.Group();
    const tagCord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.18), ropeMat);
    tagCord.position.set(0, 0.09, 0);
    const tagBadge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.01), new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.3 }));
    tagBadge.position.set(0, -0.05, 0);
    const tagStar = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), grommetMat);
    tagStar.position.set(0, -0.05, 0.01);
    tagGroup.add(tagCord, tagBadge, tagStar);
    tagGroup.position.set(0.22, 0.28, 0.20);
    tagGroup.rotation.z = -0.3;
    bagGroup.add(tagGroup);

    group.add(bagGroup);

    // Orbiting sparkling diamond gemstones
    const gemGeo = new THREE.OctahedronGeometry(0.08, 0);
    const gemMat = new THREE.MeshStandardMaterial({ color: 0xc4b5fd, roughness: 0.1, metalness: 0.95 });
    const gems = [];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Mesh(gemGeo, gemMat);
      group.add(g);
      gems.push(g);
    }
    const sparks = createParticleCloud(30, 0xa78bfa, 0.75);
    group.add(sparks);
    group.userData = { gems, sparks, type: 'shopping' };

  } else if (cat.includes('travel') || cat.includes('transport') || cat.includes('flight') || /\bcar\b/.test(cat) || cat.includes('transit') || cat.includes('fuel')) {
    // 3. Travel: Detailed Commercial Jet Airliner accompanied by Rotating Miniature Globe
    const planeGroup = new THREE.Group();

    // Fuselage
    const planeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.65 });
    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.86, 24), planeMat);
    fuselage.rotation.x = Math.PI / 2;
    planeGroup.add(fuselage);

    // Aerodynamic Nose
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 24), planeMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.52;
    planeGroup.add(nose);

    // Flight deck / Cockpit windshield (dark wrap-around glass)
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.05, metalness: 0.95 });
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.10), glassMat);
    cockpit.position.set(0, 0.055, 0.44);
    planeGroup.add(cockpit);

    // Swept delta wings with upturned winglets
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.02, 0.22), planeMat);
    wing.position.set(0, 0, 0.06);
    planeGroup.add(wing);

    // Winglets on tips
    const wingletL = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.08, 0.08), planeMat);
    wingletL.position.set(-0.48, 0.04, 0.06);
    wingletL.rotation.z = -0.5;
    const wingletR = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.08, 0.08), planeMat);
    wingletR.position.set(0.48, 0.04, 0.06);
    wingletR.rotation.z = 0.5;
    planeGroup.add(wingletL, wingletR);

    // Twin turbofan jet engines beneath wings
    const engineMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.2, metalness: 0.85 });
    const exhaustMat = new THREE.MeshBasicMaterial({ color: 0x06b6d4 });
    const engL = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 16), engineMat);
    engL.rotation.x = Math.PI / 2;
    engL.position.set(-0.24, -0.06, 0.06);
    const exhL = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 12), exhaustMat);
    exhL.rotation.x = Math.PI / 2;
    exhL.position.set(-0.24, -0.06, -0.03);
    const engR = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 16), engineMat);
    engR.rotation.x = Math.PI / 2;
    engR.position.set(0.24, -0.06, 0.06);
    const exhR = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 12), exhaustMat);
    exhR.rotation.x = Math.PI / 2;
    exhR.position.set(0.24, -0.06, -0.03);
    planeGroup.add(engL, exhL, engR, exhR);

    // Vertical fin and horizontal tail stabilizers
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, 0.16), planeMat);
    fin.position.set(0, 0.12, -0.32);
    const tailStabs = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.015, 0.10), planeMat);
    tailStabs.position.set(0, 0.06, -0.34);
    planeGroup.add(fin, tailStabs);

    planeGroup.position.set(-0.10, 0.16, 0.10);
    planeGroup.rotation.y = -0.35;
    planeGroup.rotation.z = 0.12;
    group.add(planeGroup);

    // Rotating Miniature Globe
    const globeGroup = new THREE.Group();
    const oceanMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.35, metalness: 0.3 })
    );
    globeGroup.add(oceanMesh);

    // Meridian / Equator rings representing continents & globe grid
    const landRingMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.4, metalness: 0.2 });
    const equator = new THREE.Mesh(new THREE.TorusGeometry(0.284, 0.012, 12, 36), landRingMat);
    equator.rotation.x = Math.PI / 2;
    const meridian1 = new THREE.Mesh(new THREE.TorusGeometry(0.284, 0.012, 12, 36), landRingMat);
    const meridian2 = new THREE.Mesh(new THREE.TorusGeometry(0.284, 0.012, 12, 36), landRingMat);
    meridian2.rotation.y = Math.PI / 2;
    globeGroup.add(equator, meridian1, meridian2);

    globeGroup.position.set(0.40, -0.20, -0.15);
    globeGroup.rotation.x = 0.3;
    group.add(globeGroup);

    // Glowing orbital contrail
    const contrailGeo = new THREE.TorusGeometry(0.78, 0.015, 16, 64);
    const contrailMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true });
    const contrail = new THREE.Mesh(contrailGeo, contrailMat);
    contrail.rotation.y = Math.PI / 4;
    group.add(contrail);

    const clouds = createParticleCloud(30, 0xbae6fd, 0.85);
    group.add(clouds);
    group.userData = { plane: planeGroup, globe: globeGroup, contrail, clouds, exhaust: exhL, type: 'travel' };

  } else if (cat.includes('entertain') || cat.includes('movie') || cat.includes('film') || cat.includes('game')) {
    // 4. Entertainment: Cinematic Clapperboard with Film Reel elements & Curved Screen
    const slateGroup = new THREE.Group();

    // Director's clapperboard slate
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.2 });
    const slateBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.40, 0.035), slateMat);
    slateGroup.add(slateBase);

    // Production lines on slate
    const lineMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3 });
    const line1 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.008, 0.04), lineMat);
    line1.position.set(0, 0.05, 0.002);
    const line2 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.008, 0.04), lineMat);
    line2.position.set(0, -0.06, 0.002);
    slateGroup.add(line1, line2);

    // Hinged striped clapper stick on top
    const clapperStick = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.04), slateMat);
    clapperStick.position.set(0, 0.23, 0);
    clapperStick.rotation.z = 0.22; // angled open
    // Striped markings
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 });
    for (let s = -0.22; s <= 0.22; s += 0.11) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.082, 0.045), stripeMat);
      stripe.position.set(s, 0, 0);
      stripe.rotation.z = 0.3;
      clapperStick.add(stripe);
    }
    slateGroup.add(clapperStick);
    slateGroup.position.set(-0.16, 0.08, 0.08);
    group.add(slateGroup);

    // Vintage 35mm metallic film reel spool
    const reelGroup = new THREE.Group();
    const reelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.2, metalness: 0.88 });
    const f1 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.015, 32), reelMat);
    f1.position.z = -0.04;
    f1.rotation.x = Math.PI / 2;
    const f2 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.015, 32), reelMat);
    f2.position.z = 0.04;
    f2.rotation.x = Math.PI / 2;
    const reelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.08, 20), reelMat);
    reelHub.rotation.x = Math.PI / 2;
    reelGroup.add(f1, f2, reelHub);

    // Film strip winding out
    const filmMat = new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.2, metalness: 0.4 });
    const filmStrip = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.02, 12, 32, Math.PI * 1.2), filmMat);
    filmStrip.rotation.x = Math.PI / 2;
    reelGroup.add(filmStrip);

    reelGroup.position.set(0.24, -0.10, -0.05);
    group.add(reelGroup);

    // Curved cinema screen backdrop
    const screenGeo = new THREE.CylinderGeometry(1.0, 1.0, 0.52, 32, 1, true, -Math.PI / 5, (2 * Math.PI) / 5);
    const screenMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, side: THREE.DoubleSide });
    const screen = new THREE.Mesh(screenGeo, screenMat);
    screen.position.set(0, 0, -0.32);
    group.add(screen);

    // Glowing magenta neon framing ring
    const neonRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.018, 16, 48),
      new THREE.MeshBasicMaterial({ color: 0xec4899, wireframe: true })
    );
    group.add(neonRing);

    const sparks = createParticleCloud(32, 0xf472b6, 0.8);
    group.add(sparks);
    group.userData = { clapper: clapperStick, f1, f2, reel: reelGroup, neonRing, sparks, type: 'entertainment' };

  } else if (cat.includes('health') || cat.includes('medical') || cat.includes('pharma') || cat.includes('doctor')) {
    // 5. Healthcare: First-Aid Medical Kit Box with clear cross and latches
    const kitGroup = new THREE.Group();

    // Kit casing: Pure emergency white rounded case
    const caseMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.15 });
    const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.52, 0.34), caseMat);
    kitGroup.add(caseMesh);

    // Molded carrying handle on top
    const handleMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.4 });
    const kitHandle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 12, 24, Math.PI), handleMat);
    kitHandle.position.set(0, 0.26, 0);
    kitGroup.add(kitHandle);

    // Dual metallic clasps / latches on front
    const latchMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.12, metalness: 0.95 });
    const latchL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.03), latchMat);
    latchL.position.set(-0.18, 0.02, 0.175);
    const latchR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.03), latchMat);
    latchR.position.set(0.18, 0.02, 0.175);
    kitGroup.add(latchL, latchR);

    // Prominently embossed 3D Medical Cross on front
    const crossMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.35,
      roughness: 0.2
    });
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.03), crossMat);
    crossH.position.set(0, 0, 0.175);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.03), crossMat);
    crossV.position.set(0, 0, 0.175);
    kitGroup.add(crossH, crossV);

    // Central pulsing vital heart jewel
    const heartGeo = new THREE.SphereGeometry(0.09, 16, 16);
    const heartMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.9 });
    const heart = new THREE.Mesh(heartGeo, heartMat);
    heart.position.set(0, 0, 0.19);
    kitGroup.add(heart);

    group.add(kitGroup);

    // DNA / Cardiogram orbit rings
    const dna1Geo = new THREE.TorusGeometry(0.66, 0.015, 16, 48);
    const dna1Mat = new THREE.MeshBasicMaterial({ color: 0xef4444, wireframe: true });
    const dna1 = new THREE.Mesh(dna1Geo, dna1Mat);
    dna1.rotation.x = Math.PI / 4;
    const dna2 = new THREE.Mesh(dna1Geo, dna1Mat);
    dna2.rotation.y = Math.PI / 4;
    group.add(dna1, dna2);

    const vitals = createParticleCloud(30, 0xfca5a5, 0.75);
    group.add(vitals);
    group.userData = { kit: kitGroup, heart, dna1, dna2, vitals, type: 'healthcare' };

  } else if (cat.includes('edu') || cat.includes('school') || cat.includes('book') || cat.includes('college') || cat.includes('learn')) {
    // 6. Education: Stack of Academic Hardcover Books with Graduation Cap
    const bookStack = new THREE.Group();

    function createBook(width, height, depth, coverColorHex) {
      const book = new THREE.Group();
      const coverMat = new THREE.MeshStandardMaterial({ color: coverColorHex, roughness: 0.32, metalness: 0.2 });
      const cover = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), coverMat);
      const pageMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 });
      const pages = new THREE.Mesh(new THREE.BoxGeometry(width - 0.03, height - 0.02, depth - 0.03), pageMat);
      pages.position.x = 0.015;
      book.add(cover, pages);
      return book;
    }

    // Book 1 (Bottom, Burgundy)
    const b1 = createBook(0.80, 0.11, 0.62, 0x831843);
    b1.position.y = -0.16;
    bookStack.add(b1);

    // Book 2 (Middle, Royal Navy Blue, angled 12 degrees)
    const b2 = createBook(0.74, 0.10, 0.56, 0x1e3a8a);
    b2.position.y = -0.05;
    b2.rotation.y = 0.18;
    const ribbon = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.005, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 })
    );
    ribbon.position.set(0.34, 0, 0);
    ribbon.rotation.y = 0.3;
    b2.add(ribbon);
    bookStack.add(b2);

    // Book 3 (Top, Forest Emerald Green)
    const b3 = createBook(0.68, 0.09, 0.50, 0x065f46);
    b3.position.y = 0.05;
    b3.rotation.y = -0.08;
    bookStack.add(b3);

    // Graduation Mortarboard Cap resting on top
    const capGroup = new THREE.Group();
    const capMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.25 });
    const skull = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 24), capMat);
    skull.position.y = 0.16;
    capGroup.add(skull);

    const capTop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.032, 0.68), capMat);
    capTop.rotation.y = Math.PI / 4;
    capTop.position.y = 0.23;
    capGroup.add(capTop);

    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.18, metalness: 0.92 });
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), goldMat);
    btn.position.y = 0.255;
    capGroup.add(btn);

    const tasselCord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.26, 8), goldMat);
    tasselCord.position.set(0.18, 0.16, 0.18);
    tasselCord.rotation.z = -Math.PI / 5;
    const tasselBrush = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 0.12, 12), goldMat);
    tasselBrush.position.set(0.26, 0.05, 0.24);
    capGroup.add(tasselCord, tasselBrush);

    bookStack.add(capGroup);
    group.add(bookStack);

    // Radiant wisdom halo
    const haloGeo = new THREE.TorusGeometry(0.68, 0.015, 16, 48);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa, wireframe: true });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = Math.PI / 2;
    group.add(halo);

    const stars = createParticleCloud(30, 0xfde047, 0.75);
    group.add(stars);
    group.userData = { books: bookStack, capTop, halo, stars, type: 'education' };

  } else if (cat.includes('util') || cat.includes('bill') || cat.includes('electric') || cat.includes('power')) {
    // 7. Utilities: Industrial Electric Meter with 3D Extruded Lightning Bolt Symbol
    const meterGroup = new THREE.Group();

    // Meter casing: Rugged industrial utility enclosure
    const caseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.5 });
    const casing = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.72, 0.32), caseMat);
    meterGroup.add(casing);

    // Glass meter dome
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.1,
      metalness: 0.8,
      transparent: true,
      opacity: 0.75
    });
    const glassDome = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 32), glassMat);
    glassDome.rotation.x = Math.PI / 2;
    glassDome.position.set(0, 0.08, 0.17);
    meterGroup.add(glassDome);

    // Glowing digital LCD readout panel
    const lcdMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.8
    });
    const lcdPanel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.02), lcdMat);
    lcdPanel.position.set(0, 0.08, 0.17);
    meterGroup.add(lcdPanel);

    // Aluminum spinning meter disc
    const discMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });
    const meterDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.012, 24), discMat);
    meterDisc.rotation.x = Math.PI / 2;
    meterDisc.position.set(0, -0.12, 0.17);
    meterGroup.add(meterDisc);

    // Conduit terminal pipes at bottom
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 });
    const pipeL = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 12), pipeMat);
    pipeL.position.set(-0.16, -0.40, 0);
    const pipeR = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 12), pipeMat);
    pipeR.position.set(0.16, -0.40, 0);
    meterGroup.add(pipeL, pipeR);

    // 3D Extruded Lightning Bolt Symbol (hovering with high-voltage emissive glow)
    const boltShape = new THREE.Shape();
    boltShape.moveTo(0.05, 0.32);
    boltShape.lineTo(-0.16, 0.02);
    boltShape.lineTo(-0.02, 0.02);
    boltShape.lineTo(-0.12, -0.32);
    boltShape.lineTo(0.16, -0.02);
    boltShape.lineTo(0.02, -0.02);
    boltShape.closePath();

    const boltGeo = new THREE.ExtrudeGeometry(boltShape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015 });
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.15,
      metalness: 0.4
    });
    const lightningMesh = new THREE.Mesh(boltGeo, boltMat);
    lightningMesh.position.set(0, 0.06, 0.24);
    lightningMesh.scale.set(0.9, 0.9, 0.9);
    meterGroup.add(lightningMesh);

    group.add(meterGroup);

    // High-voltage plasma containment rings
    const r1Geo = new THREE.TorusGeometry(0.68, 0.018, 16, 48);
    const rMat = new THREE.MeshBasicMaterial({ color: 0x818cf8, wireframe: true });
    const r1 = new THREE.Mesh(r1Geo, rMat);
    const r2 = new THREE.Mesh(r1Geo, rMat);
    r2.rotation.x = Math.PI / 2;
    group.add(r1, r2);

    const plasma = createParticleCloud(35, 0xa5b4fc, 0.8);
    group.add(plasma);
    group.userData = { meter: meterGroup, meterDisc, lightning: lightningMesh, r1, r2, plasma, type: 'utilities' };

  } else if (cat.includes('grocer')) {
    // 8. Groceries: Miniature Shopping Basket with recognizable produce & products
    const basketContainer = new THREE.Group();

    // Basket body: Wireframe/metallic supermarket shopping basket base
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.6 });
    const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.02, 0.48), baseMat);
    baseMesh.position.y = -0.16;
    basketContainer.add(baseMesh);

    // Rim frame (top perimeter)
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.85 });
    const rimT = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.03, 0.03), rimMat);
    rimT.position.set(0, 0.16, -0.24);
    const rimB = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.03, 0.03), rimMat);
    rimB.position.set(0, 0.16, 0.24);
    const rimL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.51), rimMat);
    rimL.position.set(-0.38, 0.16, 0);
    const rimR = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.51), rimMat);
    rimR.position.set(0.38, 0.16, 0);
    basketContainer.add(rimT, rimB, rimL, rimR);

    // Wire slatted walls
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.7 });
    for (let x = -0.32; x <= 0.32; x += 0.08) {
      const ribF = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32), wireMat);
      ribF.position.set(x, 0, 0.24);
      const ribB = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32), wireMat);
      ribB.position.set(x, 0, -0.24);
      basketContainer.add(ribF, ribB);
    }
    for (let z = -0.20; z <= 0.20; z += 0.08) {
      const ribL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32), wireMat);
      ribL.position.set(-0.38, 0, z);
      const ribR = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32), wireMat);
      ribR.position.set(0.38, 0, z);
      basketContainer.add(ribL, ribR);
    }

    // Folding arched handles with black grips
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.2, metalness: 0.9 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });

    const handleF = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.016, 12, 32, Math.PI), handleMat);
    handleF.position.set(0, 0.16, 0.16);
    handleF.rotation.x = 0.35;
    const gripF = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 12), gripMat);
    gripF.rotation.z = Math.PI / 2;
    gripF.position.set(0, 0.24, 0);
    handleF.add(gripF);

    const handleB = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.016, 12, 32, Math.PI), handleMat);
    handleB.position.set(0, 0.16, -0.16);
    handleB.rotation.x = -0.35;
    const gripB = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 12), gripMat);
    gripB.rotation.z = Math.PI / 2;
    gripB.position.set(0, 0.24, 0);
    handleB.add(gripB);

    basketContainer.add(handleF, handleB);
    group.add(basketContainer);

    // --- RECOGNIZABLE GROCERIES INSIDE THE BASKET ---
    // 1. Red Gala Apple (stem + leaf)
    const appleGroup = new THREE.Group();
    const appleMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 20, 20),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.22, metalness: 0.08 })
    );
    appleMesh.scale.set(1.0, 0.92, 1.0);
    const appleStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.014, 0.05, 8),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 })
    );
    appleStem.position.set(0, 0.11, 0);
    appleStem.rotation.z = 0.2;
    const appleLeaf = new THREE.Mesh(
      new THREE.ConeGeometry(0.025, 0.06, 4),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.4 })
    );
    appleLeaf.position.set(0.025, 0.11, 0);
    appleLeaf.rotation.z = -0.6;
    appleGroup.add(appleMesh, appleStem, appleLeaf);
    appleGroup.position.set(-0.16, 0.05, -0.06);
    group.add(appleGroup);

    // 2. Fresh Orange / Citrus
    const orangeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 20, 20),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55, metalness: 0.05 })
    );
    orangeMesh.position.set(0.15, 0.04, -0.07);
    group.add(orangeMesh);

    // 3. Crisp Carrot (tapered root + leafy fern top)
    const carrotGroup = new THREE.Group();
    const carrotRoot = new THREE.Mesh(
      new THREE.ConeGeometry(0.05, 0.30, 16),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.42 })
    );
    carrotRoot.rotation.x = Math.PI; // point downward
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 });
    for (let l = 0; l < 3; l++) {
      const lf = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.10, 6), leafMat);
      lf.position.set(Math.cos(l * 2) * 0.02, 0.18, Math.sin(l * 2) * 0.02);
      lf.rotation.z = (l - 1) * 0.25;
      carrotGroup.add(lf);
    }
    carrotGroup.add(carrotRoot);
    carrotGroup.position.set(0.20, 0.08, 0.09);
    carrotGroup.rotation.z = 0.35;
    carrotGroup.rotation.y = -0.2;
    group.add(carrotGroup);

    // 4. Dairy Milk Carton (pure white carton + blue brand band + screw cap)
    const milkGroup = new THREE.Group();
    const milkBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.26, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 })
    );
    const milkBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.165, 0.07, 0.165),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3 })
    );
    milkBand.position.y = 0.02;
    const milkGable = new THREE.Mesh(
      new THREE.ConeGeometry(0.115, 0.08, 4),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 })
    );
    milkGable.rotation.y = Math.PI / 4;
    milkGable.position.y = 0.17;
    const milkCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.025, 12),
      new THREE.MeshStandardMaterial({ color: 0x0284c7 })
    );
    milkCap.position.set(0.04, 0.19, 0.04);
    milkGroup.add(milkBody, milkBand, milkGable, milkCap);
    milkGroup.position.set(-0.15, 0.08, 0.10);
    group.add(milkGroup);

    // 5. Bakery Baguette / Artisan Bread (golden brown baked crust)
    const breadGroup = new THREE.Group();
    const breadBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.36, 16),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 })
    );
    const cap1 = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 }));
    cap1.position.y = 0.18;
    const cap2 = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 }));
    cap2.position.y = -0.18;
    breadGroup.add(breadBody, cap1, cap2);
    breadGroup.position.set(0.02, 0.12, -0.10);
    breadGroup.rotation.set(0.3, 0.2, -0.6);
    group.add(breadGroup);

    // 6. Cluster of Fresh Purple Grapes
    const grapeMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.25, metalness: 0.1 });
    const grapeGroup = new THREE.Group();
    const grapePositions = [
      [0, 0, 0], [0.045, 0.02, 0.02], [-0.045, 0.02, 0.01],
      [0.02, -0.04, 0.02], [-0.02, -0.04, 0.01], [0.03, 0.04, -0.03], [0, -0.07, 0.03]
    ];
    grapePositions.forEach(([gx, gy, gz]) => {
      const grape = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 12), grapeMat);
      grape.position.set(gx, gy, gz);
      grapeGroup.add(grape);
    });
    grapeGroup.position.set(0.02, 0.06, 0.16);
    group.add(grapeGroup);

    // Eco halo and fresh leaf particles
    const ecoHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.015, 16, 56),
      new THREE.MeshBasicMaterial({ color: 0x10b981, wireframe: true })
    );
    ecoHalo.rotation.x = Math.PI / 2;
    group.add(ecoHalo);

    const leaves = createParticleCloud(28, 0x6ee7b7, 0.85);
    group.add(leaves);
    group.userData = { basket: basketContainer, ecoHalo, leaves, type: 'groceries' };

  } else {
    // 9. Default / General: Polished Financial Sovereign Token with ₹ Currency Symbol
    const coinGroup = new THREE.Group();

    // Heavy 24K mirror-finish gold medallion disc
    const coinGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.08, 48);
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
      roughness: 0.16,
      metalness: 0.92
    });
    const coin = new THREE.Mesh(coinGeo, coinMat);
    coin.rotation.x = Math.PI / 2;
    coinGroup.add(coin);

    // Reeded / serrated outer rim
    const rimGeo = new THREE.TorusGeometry(0.47, 0.024, 16, 48);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.2, metalness: 0.95 });
    const outerRim = new THREE.Mesh(rimGeo, rimMat);
    coinGroup.add(outerRim);

    // Inner bead relief ring
    const innerRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.016, 16, 48),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.95 })
    );
    coinGroup.add(innerRim);

    // Embossed 3D ₹ Indian Rupee Symbol on both front and back
    const glyphMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.12, metalness: 0.95 });
    function createRupeeGlyph(zPos) {
      const g = new THREE.Group();
      const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.025), glyphMat);
      bar1.position.set(0, 0.14, 0);
      const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.038, 0.025), glyphMat);
      bar2.position.set(-0.02, 0.06, 0);
      const rCurve = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 12, 24, Math.PI), glyphMat);
      rCurve.position.set(-0.02, 0.06, 0);
      rCurve.rotation.z = -Math.PI / 2;
      const stem = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.32, 0.025), glyphMat);
      stem.position.set(-0.10, 0.02, 0);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.20, 0.025), glyphMat);
      leg.position.set(0.04, -0.09, 0);
      leg.rotation.z = -Math.PI / 4;
      g.add(bar1, bar2, rCurve, stem, leg);
      g.position.z = zPos;
      return g;
    }

    coinGroup.add(createRupeeGlyph(0.045));
    coinGroup.add(createRupeeGlyph(-0.045));
    group.add(coinGroup);

    // Concentric celestial halo
    const haloGeo = new THREE.TorusGeometry(0.66, 0.018, 16, 64);
    const haloMat = new THREE.MeshBasicMaterial({ color: themeColorHex, wireframe: true });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    group.add(halo);

    const sparks = createParticleCloud(32, 0xfde68a, 0.8);
    group.add(sparks);
    group.userData = { coin: coinGroup, halo, sparks, type: 'general' };
  }

  return group;
}

/**
 * Creates an interactive 3D QR Risk Object overlaid directly over the live camera feed.
 * 
 * @param {HTMLElement} hostElement Overlay container element mounted inside the live scanner viewport
 * @param {Object} initialAnalysis QR analysis data from backend
 * @returns {Object} { update(newAnalysis), setVisible(bool), destroy() }
 */
export function create3DQRCard(hostElement, initialAnalysis) {
  let analysis = initialAnalysis;
  let animationId = null;
  let currentXRSession = null;
  let isDestroyed = false;
  let activeQRModel = null;

  function getRiskTheme(data) {
    const isHigh = data.risk_classification === 'High Risk' || data.risk_level === 'HIGH';
    const isCaution = data.risk_classification === 'Suspicious' || data.risk_level === 'CAUTION';

    if (isHigh) {
      return {
        colorHex: 0xef4444,
        colorCss: '#ef4444',
        badgeClass: 'badge-error',
        badgeText: 'High Risk',
        cardPill: '⚠ HIGH RISK DETECTED',
        textColor: '#fca5a5'
      };
    } else if (isCaution) {
      return {
        colorHex: 0xf59e0b,
        colorCss: '#f59e0b',
        badgeClass: 'badge-warning',
        badgeText: 'Suspicious',
        cardPill: '⚠ SUSPICIOUS PATTERNS',
        textColor: '#fde68a'
      };
    } else {
      return {
        colorHex: 0x10b981,
        colorCss: '#10b981',
        badgeClass: 'badge-success',
        badgeText: 'Low Risk',
        cardPill: '✓ LOW STRUCTURAL RISK',
        textColor: '#a7f3d0'
      };
    }
  }

  let theme = getRiskTheme(analysis);

  // Mount HTML structure directly inside camera overlay wrapper
  hostElement.innerHTML = `
    <div class="camera-overlay-wrapper">
      <!-- Camera HUD Top: Mode & WebXR Trigger -->
      <div class="camera-hud-top">
        <span id="qr-cam-mode-label" class="camera-hud-badge">3D Camera Overlay Preview — AR tracking unavailable on this device</span>
        <button id="btn-qr-start-webxr" class="btn btn-accent btn-sm" style="display: none; padding: 3px 8px; font-size: 0.75rem;">
          Start WebXR AR Surface Placement
        </button>
      </div>

      <!-- Transparent 3D Canvas Host -->
      <div id="qr-3d-canvas-host" class="camera-overlay-canvas-host"></div>

      <!-- Camera HUD Bottom: Key Metrics Floating over Live Feed -->
      <div class="camera-hud-bottom">
        <div class="camera-hud-stats-bar">
          <div class="hud-stat-item">
            <span>Risk Level</span>
            <strong id="qr-hud-risk-badge" class="${theme.colorCss === '#ef4444' ? 'text-danger' : (theme.colorCss === '#f59e0b' ? 'text-warning' : 'text-success')}">
              ${theme.badgeText}
            </strong>
          </div>
          <div class="hud-stat-item">
            <span>Risk Score</span>
            <strong id="qr-hud-score-val" class="text-primary">${analysis.risk_score != null ? analysis.risk_score : 0}/100</strong>
          </div>
          <div class="hud-stat-item" style="max-width: 50%;">
            <span>Primary Indication</span>
            <strong id="qr-hud-reason" class="font-xs" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 160px;">
              ${escapeHtml(analysis.risk_reasons?.[0] || 'Standard payload')}
            </strong>
          </div>
        </div>
      </div>

      <!-- WebXR Surface Placement DOM Overlay -->
      <div id="qr-webxr-overlay" class="webxr-dom-overlay" style="display: none;">
        <div class="xr-hud-top">
          <div class="xr-title-badge">SpendSense AR • Physical Surface Placement</div>
          <button id="btn-qr-exit-xr" class="btn btn-danger btn-sm">Exit AR</button>
        </div>
        <div class="xr-hud-instructions">
          <p id="qr-xr-prompt">Scanning real-world surfaces... Move phone slowly over table or floor to place 3D risk card.</p>
        </div>
      </div>
    </div>
  `;

  const canvasHost = hostElement.querySelector('#qr-3d-canvas-host');
  const modeLabel = hostElement.querySelector('#qr-cam-mode-label');
  const startXRBtn = hostElement.querySelector('#btn-qr-start-webxr');
  const xrOverlay = hostElement.querySelector('#qr-webxr-overlay');
  const exitXRBtn = hostElement.querySelector('#btn-qr-exit-xr');
  const xrPrompt = hostElement.querySelector('#qr-xr-prompt');
  const hudRiskBadge = hostElement.querySelector('#qr-hud-risk-badge');
  const hudScoreVal = hostElement.querySelector('#qr-hud-score-val');
  const hudReason = hostElement.querySelector('#qr-hud-reason');

  // Check WebXR
  checkWebXRSupport().then(supported => {
    if (isDestroyed) return;
    if (supported) {
      modeLabel.textContent = 'WebXR AR Ready';
      startXRBtn.style.display = 'inline-flex';
    } else {
      modeLabel.textContent = '3D Camera Overlay Preview — AR tracking unavailable on this device';
    }
  });

  // Texture generator for 3D Information Panel (high resolution 1024x720)
  function drawTexture(data, currentTheme) {
    const cvs = document.createElement('canvas');
    cvs.width = 1024;
    cvs.height = 720;
    const ctx = cvs.getContext('2d');

    // High-contrast semi-transparent backdrop so camera is visible around it
    const grad = ctx.createLinearGradient(0, 0, 1024, 720);
    grad.addColorStop(0, 'rgba(10, 15, 29, 0.94)');
    grad.addColorStop(1, 'rgba(30, 41, 59, 0.96)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(0, 0, 1024, 720, 48);
    ctx.fill();

    // Glowing border in risk color
    ctx.strokeStyle = currentTheme.colorCss;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.roundRect(0, 0, 1024, 720, 48);
    ctx.stroke();

    // Header
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('SPENDSENSE AR • SECURITY RISK ASSESSMENT', 70, 84);

    // Classification Pill
    ctx.fillStyle = currentTheme.colorCss;
    ctx.beginPath();
    ctx.roundRect(70, 116, 560, 72, 16);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 36px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(currentTheme.cardPill, 96, 166);

    // Risk Score
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 54px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const scoreVal = data.risk_score != null ? data.risk_score : 0;
    ctx.fillText(`Risk Score: ${scoreVal} / 100`, 70, 268);

    // Payload preview
    ctx.fillStyle = '#38bdf8';
    ctx.font = '32px monospace';
    const raw = data.raw_payload || '';
    const trunc = raw.length > 40 ? raw.substring(0, 38) + '...' : raw;
    ctx.fillText(trunc, 70, 338);

    // Key Indicators
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('Key Indicators:', 70, 410);

    ctx.font = '30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = '#94a3b8';
    const reasons = data.risk_reasons || [];
    const r1 = reasons[0] || 'No abnormal structural indicators detected.';
    const r2 = reasons[1] || '';
    ctx.fillText(`• ${r1.length > 44 ? r1.substring(0, 42) + '...' : r1}`, 70, 460);
    if (r2) {
      ctx.fillText(`• ${r2.length > 44 ? r2.substring(0, 42) + '...' : r2}`, 70, 510);
    }

    // Recommended Action
    ctx.fillStyle = currentTheme.colorCss;
    ctx.font = 'bold 32px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const action = data.recommended_action || 'Proceed with standard caution.';
    ctx.fillText(`Action: ${action.length > 42 ? action.substring(0, 40) + '...' : action}`, 70, 610);

    const texture = new THREE.CanvasTexture(cvs);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
  }

  // 3D Scene Setup with Transparent Background
  const scene = new THREE.Scene();
  scene.background = null;

  const width = canvasHost.clientWidth || hostElement.clientWidth || 400;
  const height = canvasHost.clientHeight || hostElement.clientHeight || 320;
  const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
  camera.position.set(0, 0.05, 2.9);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
  canvasHost.appendChild(renderer.domElement);

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (isDestroyed) return;
      const w = hostElement.clientWidth || canvasHost.clientWidth;
      const h = hostElement.clientHeight || canvasHost.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(hostElement);
  }

  // Sharp & Atmospheric Lighting (Ambient + Key Directional + Rim Light)
  const ambientLight = new THREE.AmbientLight(0xffffff, 1.1);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.3);
  dirLight.position.set(-2, 3, 2.5);
  scene.add(dirLight);

  const rimLight = new THREE.DirectionalLight(theme.colorHex, 0.9);
  rimLight.position.set(2, -1, -2);
  scene.add(rimLight);

  const pointLight = new THREE.PointLight(theme.colorHex, 2.4, 50);
  pointLight.position.set(1.5, 2.5, 3.5);
  scene.add(pointLight);

  // 3D Objects Group
  const cardGroup = new THREE.Group();
  scene.add(cardGroup);

  // 1. Dedicated 3D Security Risk Object (Shield / Radar / Hazard Core)
  activeQRModel = buildQRRisk3DObject(analysis.risk_classification || analysis.risk_level, theme.colorHex);
  activeQRModel.position.set(0, 0.95, 0);
  cardGroup.add(activeQRModel);

  // 2. Holographic Information Card
  let cardTexture = drawTexture(analysis, theme);
  const cardGeo = new THREE.BoxGeometry(2.05, 1.35, 0.04);
  const cardMat = new THREE.MeshStandardMaterial({
    map: cardTexture,
    roughness: 0.2,
    metalness: 0.1
  });
  const cardMesh = new THREE.Mesh(cardGeo, cardMat);
  cardMesh.position.set(0, -0.25, 0);
  cardGroup.add(cardMesh);

  // Drag-to-rotate interaction directly over live camera
  let isDragging = false;
  let prevX = 0;
  let prevY = 0;

  renderer.domElement.addEventListener('pointerdown', (e) => {
    isDragging = true;
    prevX = e.clientX;
    prevY = e.clientY;
  });

  const onPointerMove = (e) => {
    if (!isDragging) return;
    const deltaX = e.clientX - prevX;
    const deltaY = e.clientY - prevY;
    cardGroup.rotation.y += deltaX * 0.01;
    cardGroup.rotation.x += deltaY * 0.01;
    prevX = e.clientX;
    prevY = e.clientY;
  };

  const onPointerUp = () => { isDragging = false; };
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  // Animation Loop
  function animate() {
    if (isDestroyed) return;
    animationId = requestAnimationFrame(animate);
    const time = Date.now() * 0.001;

    if (!isDragging) {
      cardGroup.rotation.y += 0.005;
      cardGroup.position.y = Math.sin(time * 1.5) * 0.03;
    }

    // Animate Dedicated QR Risk Object components
    if (activeQRModel && activeQRModel.userData) {
      const u = activeQRModel.userData;
      if (u.r1) u.r1.rotation.z += 0.016;
      if (u.r2) {
        u.r2.rotation.x += 0.014;
        u.r2.rotation.y += 0.012;
      }
      if (u.r3) u.r3.rotation.z -= 0.018;
      if (u.core) {
        u.core.rotation.y += 0.012;
        const pulse = 1.0 + Math.sin(time * u.pulseSpeed) * 0.05;
        u.core.scale.set(pulse, pulse, pulse);
      }
      if (u.particles) {
        u.particles.rotation.y += 0.008;
      }
    }

    renderer.render(scene, camera);
  }
  animate();

  // WebXR Surface Placement
  async function startWebXR() {
    try {
      const session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay', 'local-floor'],
        domOverlay: { root: xrOverlay }
      });
      currentXRSession = session;
      xrOverlay.style.display = 'block';

      const xrRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      xrRenderer.xr.enabled = true;
      await xrRenderer.xr.setSession(session);

      const xrScene = new THREE.Scene();
      const xrCamera = new THREE.PerspectiveCamera();
      xrScene.add(new THREE.HemisphereLight(0xffffff, 0xbbbbff, 1.2));

      // Hit-test reticle ring
      const reticleGeo = new THREE.RingGeometry(0.12, 0.16, 32).rotateX(-Math.PI / 2);
      const reticleMat = new THREE.MeshBasicMaterial({ color: theme.colorHex });
      const reticle = new THREE.Mesh(reticleGeo, reticleMat);
      reticle.matrixAutoUpdate = false;
      reticle.visible = false;
      xrScene.add(reticle);

      const viewerSpace = await session.requestReferenceSpace('viewer');
      const hitTestSource = await session.requestHitTestSource({ space: viewerSpace });
      const refSpace = await session.requestReferenceSpace('local');

      session.addEventListener('select', () => {
        if (reticle.visible) {
          xrPrompt.textContent = 'Surface locked! Placed 3D QR Risk Object on physical plane.';
          const placedGroup = new THREE.Group();

          // Add dedicated QR 3D model
          const placedQRModel = buildQRRisk3DObject(analysis.risk_classification || analysis.risk_level, theme.colorHex);
          placedQRModel.scale.set(0.4, 0.4, 0.4);
          placedQRModel.position.set(0, 0.22, 0);
          placedGroup.add(placedQRModel);

          // Add card
          const placedTex = drawTexture(analysis, theme);
          const placedGeo = new THREE.BoxGeometry(0.35, 0.23, 0.01);
          const placedMat = new THREE.MeshStandardMaterial({ map: placedTex });
          const placedMesh = new THREE.Mesh(placedGeo, placedMat);
          placedMesh.position.set(0, 0.05, 0);
          placedGroup.add(placedMesh);

          reticle.matrix.decompose(placedGroup.position, placedGroup.quaternion, placedGroup.scale);
          placedGroup.position.y += 0.08;
          placedGroup.rotation.x = -Math.PI / 6;
          xrScene.add(placedGroup);
        }
      });

      xrRenderer.setAnimationLoop((timestamp, frame) => {
        if (!frame) return;
        const hitResults = frame.getHitTestResults(hitTestSource);
        if (hitResults.length > 0) {
          const hit = hitResults[0];
          const pose = hit.getPose(refSpace);
          reticle.visible = true;
          reticle.matrix.fromArray(pose.transform.matrix);
          xrPrompt.textContent = 'Physical surface detected! Tap screen to place 3D QR risk object.';
        } else {
          reticle.visible = false;
        }
        xrRenderer.render(xrScene, xrCamera);
      });

      session.addEventListener('end', () => {
        xrOverlay.style.display = 'none';
        currentXRSession = null;
      });
    } catch (err) {
      alert(`WebXR AR session could not be started: ${err.message}`);
      xrOverlay.style.display = 'none';
    }
  }

  startXRBtn.addEventListener('click', startWebXR);
  exitXRBtn.addEventListener('click', () => {
    if (currentXRSession) currentXRSession.end();
  });

  return {
    update(newAnalysis) {
      if (isDestroyed) return;
      analysis = newAnalysis;
      theme = getRiskTheme(analysis);

      hudRiskBadge.textContent = theme.badgeText;
      hudRiskBadge.className = theme.colorCss === '#ef4444' ? 'text-danger' : (theme.colorCss === '#f59e0b' ? 'text-warning' : 'text-success');
      hudScoreVal.textContent = `${analysis.risk_score != null ? analysis.risk_score : 0}/100`;
      hudReason.textContent = analysis.risk_reasons?.[0] || 'Standard payload';

      // Update dedicated QR Risk model
      if (activeQRModel) {
        cardGroup.remove(activeQRModel);
        disposeHierarchy(activeQRModel);
      }
      activeQRModel = buildQRRisk3DObject(analysis.risk_classification || analysis.risk_level, theme.colorHex);
      activeQRModel.position.set(0, 0.95, 0);
      cardGroup.add(activeQRModel);

      cardTexture.dispose();
      cardTexture = drawTexture(analysis, theme);
      cardMat.map = cardTexture;
      cardMat.needsUpdate = true;

      pointLight.color.setHex(theme.colorHex);
      cardGroup.visible = true;
    },
    setVisible(bool) {
      if (isDestroyed) return;
      cardGroup.visible = Boolean(bool);
      const overlayWrapper = hostElement.querySelector('.camera-overlay-wrapper');
      if (overlayWrapper) {
        overlayWrapper.style.display = bool ? 'block' : 'none';
      }
    },
    destroy() {
      isDestroyed = true;
      if (animationId) cancelAnimationFrame(animationId);
      if (currentXRSession) currentXRSession.end();
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      cardTexture.dispose();
      renderer.dispose();
      hostElement.innerHTML = '';
    }
  };
}

/**
 * Creates an interactive 3D Budget Impact Object with Category-Specific 3D Models
 * overlaid directly over the live camera feed.
 * 
 * @param {HTMLElement} hostElement Overlay container element mounted inside the live scanner viewport
 * @param {Object} initialImpact Authoritative budget impact calculation from backend
 * @returns {Object} { update(newImpact), setVisible(bool), destroy() }
 */
export function create3DBudgetCard(hostElement, initialImpact) {
  let impact = initialImpact;
  let animationId = null;
  let currentXRSession = null;
  let isDestroyed = false;
  let activeCategoryModel = null;
  let currentCategoryKey = '';

  function getAlertTheme(data) {
    const isOver = data.recommendation === 'OVER_BUDGET' || data.after_remaining < 0;
    const isCaution = data.recommendation === 'CAUTION' || data.after_utilization_pct >= 80;

    if (isOver) {
      return {
        colorHex: 0xef4444,
        colorCss: '#ef4444',
        badgeClass: 'badge-error',
        badgeText: 'Budget Limit Exceeded',
        cardPill: '⚠ BUDGET LIMIT EXCEEDED',
        textColor: '#fca5a5'
      };
    } else if (isCaution) {
      return {
        colorHex: 0xf59e0b,
        colorCss: '#f59e0b',
        badgeClass: 'badge-warning',
        badgeText: 'Near Warning Ceiling',
        cardPill: '⚠ NEAR WARNING CEILING',
        textColor: '#fde68a'
      };
    } else {
      return {
        colorHex: 0x10b981,
        colorCss: '#10b981',
        badgeClass: 'badge-success',
        badgeText: 'Within Budget',
        cardPill: '✓ WITHIN BUDGET',
        textColor: '#a7f3d0'
      };
    }
  }

  let theme = getAlertTheme(impact);

  hostElement.innerHTML = `
    <div class="camera-overlay-wrapper">
      <!-- Camera HUD Top: Mode & WebXR Trigger -->
      <div class="camera-hud-top">
        <span id="budget-cam-mode-label" class="camera-hud-badge">3D Camera Overlay Preview — AR tracking unavailable on this device</span>
        <button id="btn-budget-start-webxr" class="btn btn-accent btn-sm" style="display: none; padding: 3px 8px; font-size: 0.75rem;">
          Start WebXR AR Surface Placement
        </button>
      </div>

      <!-- Transparent 3D Canvas Host -->
      <div id="budget-3d-canvas-host" class="camera-overlay-canvas-host"></div>

      <!-- Camera HUD Bottom: Key Metrics Floating over Live Feed -->
      <div class="camera-hud-bottom">
        <div class="camera-hud-stats-bar">
          <div class="hud-stat-item">
            <span>Current Purchase Impact</span>
            <strong id="budget-hud-price" class="text-primary">
              ₹${Number(impact.proposed_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </strong>
          </div>
          <div class="hud-stat-item">
            <span>Remaining After</span>
            <strong id="budget-hud-remaining" style="color: ${theme.colorCss};">
              ₹${Number(impact.after_remaining || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </strong>
          </div>
          <div class="hud-stat-item">
            <span>Consumption</span>
            <strong id="budget-hud-utilization" style="color: ${theme.colorCss};">
              ${impact.after_utilization_pct || 0}%
            </strong>
          </div>
          <div class="hud-stat-item">
            <span>Budget Status</span>
            <strong id="budget-hud-status" style="color: ${theme.colorCss};">
              ${theme.badgeText}
            </strong>
          </div>
        </div>
      </div>

      <!-- WebXR Surface Placement DOM Overlay -->
      <div id="budget-webxr-overlay" class="webxr-dom-overlay" style="display: none;">
        <div class="xr-hud-top">
          <div class="xr-title-badge">SpendSense AR • Physical Surface Placement</div>
          <button id="btn-budget-exit-xr" class="btn btn-danger btn-sm">Exit AR</button>
        </div>
        <div class="xr-hud-instructions">
          <p id="budget-xr-prompt">Scanning real-world surfaces... Point camera at table or floor to place 3D category budget object.</p>
        </div>
      </div>
    </div>
  `;

  const canvasHost = hostElement.querySelector('#budget-3d-canvas-host');
  const modeLabel = hostElement.querySelector('#budget-cam-mode-label');
  const startXRBtn = hostElement.querySelector('#btn-budget-start-webxr');
  const xrOverlay = hostElement.querySelector('#budget-webxr-overlay');
  const exitXRBtn = hostElement.querySelector('#btn-budget-exit-xr');
  const xrPrompt = hostElement.querySelector('#budget-xr-prompt');
  const hudPrice = hostElement.querySelector('#budget-hud-price');
  const hudRemaining = hostElement.querySelector('#budget-hud-remaining');
  const hudUtilization = hostElement.querySelector('#budget-hud-utilization');
  const hudStatus = hostElement.querySelector('#budget-hud-status');

  // Check WebXR
  checkWebXRSupport().then(supported => {
    if (isDestroyed) return;
    if (supported) {
      modeLabel.textContent = 'WebXR AR Ready';
      startXRBtn.style.display = 'inline-flex';
    } else {
      modeLabel.textContent = '3D Camera Overlay Preview — AR tracking unavailable on this device';
    }
  });

  // 3D Scene Setup with Transparent Background
  const scene = new THREE.Scene();
  scene.background = null;

  const width = canvasHost.clientWidth || hostElement.clientWidth || 400;
  const height = canvasHost.clientHeight || hostElement.clientHeight || 320;
  const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
  camera.position.set(0, 0.08, 2.38);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
  canvasHost.appendChild(renderer.domElement);

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (isDestroyed) return;
      const w = hostElement.clientWidth || canvasHost.clientWidth;
      const h = hostElement.clientHeight || canvasHost.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(hostElement);
  }

  // Sharp & Atmospheric Lighting (Ambient + Key Directional + Rim Light)
  const ambientLight = new THREE.AmbientLight(0xffffff, 1.1);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.3);
  dirLight.position.set(-2, 3, 2.5);
  scene.add(dirLight);

  const rimLight = new THREE.DirectionalLight(theme.colorHex, 0.9);
  rimLight.position.set(2, -1, -2);
  scene.add(rimLight);

  const pointLight = new THREE.PointLight(theme.colorHex, 2.4, 50);
  pointLight.position.set(1.5, 2.5, 3.5);
  scene.add(pointLight);

  // Helper: Generates a razor-sharp 3D Floating Financial Badge directly over the Category Model
  function buildFloatingBadge(amount, categoryName, colorHex) {
    const bCanvas = document.createElement('canvas');
    bCanvas.width = 512;
    bCanvas.height = 120;
    const bctx = bCanvas.getContext('2d');

    bctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
    bctx.beginPath();
    bctx.roundRect(8, 8, 496, 104, 52);
    bctx.fill();

    bctx.strokeStyle = typeof colorHex === 'string' ? colorHex : `#${colorHex.toString(16).padStart(6, '0')}`;
    bctx.lineWidth = 6;
    bctx.beginPath();
    bctx.roundRect(8, 8, 496, 104, 52);
    bctx.stroke();

    bctx.fillStyle = '#38bdf8';
    bctx.font = 'bold 38px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    const text = `₹${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} • ${categoryName || 'General'}`;
    bctx.fillText(text, 256, 60);

    const bTex = new THREE.CanvasTexture(bCanvas);
    bTex.generateMipmaps = true;
    bTex.minFilter = THREE.LinearMipmapLinearFilter;
    bTex.magFilter = THREE.LinearFilter;
    if (renderer && renderer.capabilities) {
      bTex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 16);
    }
    bTex.needsUpdate = true;

    const badgePlane = new THREE.PlaneGeometry(1.0, 0.24);
    const badgeMat = new THREE.MeshBasicMaterial({
      map: bTex,
      transparent: true,
      side: THREE.DoubleSide
    });
    const badgeMesh = new THREE.Mesh(badgePlane, badgeMat);
    badgeMesh.position.set(0, 0.44, 0);
    badgeMesh.userData = { isBadge: true, texture: bTex, material: badgeMat };
    return badgeMesh;
  }

  // High-Resolution Ultra-HD Texture generator for 3D Purchase Impact Card (2048x1360, aspect ratio 1.50588)
  function drawTexture(data, currentTheme) {
    const cvs = document.createElement('canvas');
    cvs.width = 2048;
    cvs.height = 1360;
    const ctx = cvs.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.textRendering = 'optimizeLegibility';

    // 1. Deep Obsidian Card Backdrop (100% opaque, high contrast against live camera view)
    const grad = ctx.createLinearGradient(0, 0, 2048, 1360);
    grad.addColorStop(0, '#060a12');
    grad.addColorStop(0.5, '#0b1324');
    grad.addColorStop(1, '#0e172a');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(0, 0, 2048, 1360, 48);
    ctx.fill();

    // 2. Alert Glowing Border
    ctx.strokeStyle = currentTheme.colorCss;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.roundRect(0, 0, 2048, 1360, 48);
    ctx.stroke();

    // 3. Subtle Inner Outline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(20, 20, 2008, 1320, 38);
    ctx.stroke();

    // 4. Header Bar: Application Branding & Category Tag
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 38px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('SPENDSENSE AR  •  PURCHASE IMPACT', 90, 110);

    // Category Badge (Top-Right)
    const catName = (data.category_name || 'General').toUpperCase();
    ctx.fillStyle = 'rgba(168, 85, 247, 0.22)';
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(1440, 62, 518, 70, 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f3e8ff';
    ctx.font = 'bold 34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CATEGORY: ' + catName, 1699, 110);
    ctx.textAlign = 'left';

    // Divider Line 1
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(90, 165);
    ctx.lineTo(1958, 165);
    ctx.stroke();

    // 5. Hero Purchase Amount Section
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('DETECTED PURCHASE AMOUNT', 90, 230);

    // Ultra-Bold White Hero Amount
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 128px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const amountVal = Number(data.proposed_amount || 0);
    const amountFormatted = '₹' + amountVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    ctx.fillText(amountFormatted, 85, 365);

    // Item Descriptor
    const prodName = data.merchant_name || 'Price Tag Item';
    ctx.fillStyle = '#38bdf8';
    ctx.font = '500 38px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('Item: ' + (prodName.length > 36 ? prodName.substring(0, 34) + '...' : prodName), 90, 435);

    // Divider Line 2
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(90, 485);
    ctx.lineTo(1958, 485);
    ctx.stroke();

    // 6. Two High-Contrast Stat Dashboard Tiles
    // Tile 1: Remaining Budget After
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = currentTheme.colorCss;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(90, 525, 910, 400, 28);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('REMAINING BUDGET AFTER', 130, 595);

    ctx.fillStyle = currentTheme.colorCss;
    ctx.font = 'bold 84px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const remVal = Number(data.after_remaining || 0);
    const remFormatted = '₹' + remVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    ctx.fillText(remFormatted, 130, 710);

    ctx.fillStyle = '#64748b';
    ctx.font = '34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(remVal < 0 ? 'Deficit over monthly ceiling' : 'Available spending capacity', 130, 810);

    // Tile 2: Budget Consumption %
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(1048, 525, 910, 400, 28);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('BUDGET CONSUMPTION', 1088, 595);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 84px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const utilPct = `${data.after_utilization_pct || 0}%`;
    ctx.fillText(utilPct, 1088, 710);

    ctx.fillStyle = '#64748b';
    ctx.font = '34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('Of monthly total threshold', 1088, 810);

    // 7. Alert Status Banner Across Bottom
    ctx.fillStyle = currentTheme.colorCss;
    ctx.beginPath();
    ctx.roundRect(90, 970, 1868, 175, 30);
    ctx.fill();

    ctx.fillStyle = '#060a12';
    ctx.font = 'bold 64px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(currentTheme.cardPill, 1024, 1057);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Hardware-accelerated CanvasTexture with Trilinear Mipmaps and Anisotropic Filtering
    const texture = new THREE.CanvasTexture(cvs);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    if (renderer && renderer.capabilities) {
      texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 16);
    }
    texture.needsUpdate = true;
    return texture;
  }

  // 3D Objects Group
  const cardGroup = new THREE.Group();
  scene.add(cardGroup);

  // 1. Category-Specific 3D Model with Floating Financial Badge
  currentCategoryKey = (impact.category_name || '').toLowerCase();
  activeCategoryModel = buildCategory3DObject(impact.category_name, theme.colorHex);
  activeCategoryModel.position.set(0, 0.88, 0.06);
  activeCategoryModel.scale.set(0.72, 0.72, 0.72);
  let floatingBadge = buildFloatingBadge(impact.proposed_amount, impact.category_name, theme.colorHex);
  activeCategoryModel.add(floatingBadge);
  cardGroup.add(activeCategoryModel);

  // 2. Holographic Purchase Impact Card with Multi-Material Enclosure (Unlit Text Face = 100% Crisp Contrast)
  let cardTexture = drawTexture(impact, theme);
  const cardGeo = new THREE.BoxGeometry(2.048, 1.360, 0.04);

  const sideBorderMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.85,
    roughness: 0.25
  });
  const backMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.5,
    roughness: 0.4
  });
  const frontMat = new THREE.MeshBasicMaterial({
    map: cardTexture,
    toneMapped: false
  });

  const cardMaterials = [
    sideBorderMat, // +X
    sideBorderMat, // -X
    sideBorderMat, // +Y
    sideBorderMat, // -Y
    frontMat,      // +Z (front face with crisp, unlit, glare-free text)
    backMat        // -Z (rear face)
  ];
  const cardMesh = new THREE.Mesh(cardGeo, cardMaterials);
  cardMesh.position.set(0, -0.06, 0);
  cardGroup.add(cardMesh);

  // Drag-to-rotate interaction directly over live camera
  let isDragging = false;
  let prevX = 0;
  let prevY = 0;

  renderer.domElement.addEventListener('pointerdown', (e) => {
    isDragging = true;
    prevX = e.clientX;
    prevY = e.clientY;
  });

  const onPointerMove = (e) => {
    if (!isDragging) return;
    const deltaX = e.clientX - prevX;
    const deltaY = e.clientY - prevY;
    cardGroup.rotation.y += deltaX * 0.01;
    cardGroup.rotation.x += deltaY * 0.01;
    prevX = e.clientX;
    prevY = e.clientY;
  };

  const onPointerUp = () => { isDragging = false; };
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  // Animation Loop
  function animate() {
    if (isDestroyed) return;
    animationId = requestAnimationFrame(animate);
    const time = Date.now() * 0.001;

    if (!isDragging) {
      // Keep financial card facing front for crisp, immediate legibility; damped return if dragged
      cardGroup.rotation.y *= 0.94;
      cardGroup.rotation.x *= 0.94;
      cardGroup.position.y = Math.sin(time * 1.5) * 0.02;
    }

    if (activeCategoryModel) {
      activeCategoryModel.rotation.y += 0.01;
    }

    // Animate Category 3D Model components
    if (activeCategoryModel && activeCategoryModel.userData) {
      const u = activeCategoryModel.userData;
      if (u.type === 'food') {
        if (u.halo) u.halo.rotation.z += 0.015;
        if (u.steam) {
          u.steam.rotation.y += 0.01;
          u.steam.position.y = 0.32 + Math.sin(time * 2) * 0.03;
        }
      } else if (u.type === 'shopping') {
        if (u.gems) {
          u.gems.forEach((g, idx) => {
            const angle = time * 1.5 + (idx * Math.PI * 2) / 3;
            g.position.set(Math.cos(angle) * 0.58, 0.1 + Math.sin(time * 2 + idx) * 0.08, Math.sin(angle) * 0.42);
            g.rotation.y += 0.03;
            g.rotation.x += 0.02;
          });
        }
        if (u.sparks) u.sparks.rotation.y += 0.008;
      } else if (u.type === 'travel') {
        if (u.contrail) u.contrail.rotation.z += 0.02;
        if (u.clouds) u.clouds.rotation.y += 0.006;
        if (u.globe) u.globe.rotation.y += 0.015;
        if (u.plane) u.plane.position.y = 0.16 + Math.sin(time * 2.5) * 0.02;
        if (u.exhaust) {
          const exPulse = 0.9 + Math.sin(time * 8) * 0.15;
          u.exhaust.scale.set(exPulse, 1, exPulse);
        }
      } else if (u.type === 'entertainment') {
        if (u.f1) u.f1.rotation.z += 0.02;
        if (u.f2) u.f2.rotation.z += 0.02;
        if (u.reel) u.reel.rotation.z += 0.015;
        if (u.clapper) {
          u.clapper.rotation.z = 0.22 + Math.sin(time * 3) * 0.06;
        }
        if (u.neonRing) u.neonRing.rotation.z -= 0.015;
        if (u.sparks) u.sparks.rotation.y += 0.008;
      } else if (u.type === 'healthcare') {
        if (u.dna1) u.dna1.rotation.z += 0.015;
        if (u.dna2) u.dna2.rotation.z -= 0.015;
        if (u.heart) {
          const hb = 1.0 + Math.pow(Math.sin(time * 3), 4) * 0.3;
          u.heart.scale.set(hb, hb, hb);
        }
        if (u.vitals) u.vitals.rotation.y += 0.008;
      } else if (u.type === 'education') {
        if (u.halo) u.halo.rotation.z += 0.012;
        if (u.capTop) u.capTop.rotation.y = Math.PI / 4 + Math.sin(time * 1.5) * 0.05;
        if (u.stars) u.stars.rotation.y += 0.008;
      } else if (u.type === 'utilities') {
        if (u.meterDisc) u.meterDisc.rotation.z += 0.035;
        if (u.lightning) {
          const lp = 0.9 + Math.sin(time * 6) * 0.08;
          u.lightning.scale.set(lp, lp, lp);
        }
        if (u.r1) u.r1.rotation.z += 0.025;
        if (u.r2) u.r2.rotation.x -= 0.025;
        if (u.plasma) u.plasma.rotation.y += 0.01;
      } else if (u.type === 'groceries') {
        if (u.ecoHalo) u.ecoHalo.rotation.z += 0.012;
        if (u.leaves) u.leaves.rotation.y += 0.008;
        if (u.basket) u.basket.position.y = Math.sin(time * 1.8) * 0.015;
      } else {
        if (u.coin) {
          u.coin.rotation.y += 0.018;
        }
        if (u.halo) u.halo.rotation.z -= 0.01;
        if (u.sparks) u.sparks.rotation.y += 0.008;
      }
    }

    renderer.render(scene, camera);
  }
  animate();

  // WebXR Surface Placement
  async function startWebXR() {
    try {
      const session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay', 'local-floor'],
        domOverlay: { root: xrOverlay }
      });
      currentXRSession = session;
      xrOverlay.style.display = 'block';

      const xrRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      xrRenderer.xr.enabled = true;
      await xrRenderer.xr.setSession(session);

      const xrScene = new THREE.Scene();
      const xrCamera = new THREE.PerspectiveCamera();
      xrScene.add(new THREE.HemisphereLight(0xffffff, 0xbbbbff, 1.2));

      // Hit-test reticle ring
      const reticleGeo = new THREE.RingGeometry(0.12, 0.16, 32).rotateX(-Math.PI / 2);
      const reticleMat = new THREE.MeshBasicMaterial({ color: theme.colorHex });
      const reticle = new THREE.Mesh(reticleGeo, reticleMat);
      reticle.matrixAutoUpdate = false;
      reticle.visible = false;
      xrScene.add(reticle);

      const viewerSpace = await session.requestReferenceSpace('viewer');
      const hitTestSource = await session.requestHitTestSource({ space: viewerSpace });
      const refSpace = await session.requestReferenceSpace('local');

      session.addEventListener('select', () => {
        if (reticle.visible) {
          xrPrompt.textContent = 'Surface locked! Placed 3D Category Budget Object on physical plane.';
          const placedGroup = new THREE.Group();

          // Add category 3D model
          const placedCatModel = buildCategory3DObject(impact.category_name, theme.colorHex);
          placedCatModel.scale.set(0.4, 0.4, 0.4);
          placedCatModel.position.set(0, 0.22, 0);
          placedGroup.add(placedCatModel);

          // Add card
          const placedTex = drawTexture(impact, theme);
          const placedGeo = new THREE.BoxGeometry(0.35, 0.23, 0.01);
          const placedMat = new THREE.MeshStandardMaterial({ map: placedTex });
          const placedMesh = new THREE.Mesh(placedGeo, placedMat);
          placedMesh.position.set(0, 0.05, 0);
          placedGroup.add(placedMesh);

          reticle.matrix.decompose(placedGroup.position, placedGroup.quaternion, placedGroup.scale);
          placedGroup.position.y += 0.08;
          placedGroup.rotation.x = -Math.PI / 6;
          xrScene.add(placedGroup);
        }
      });

      xrRenderer.setAnimationLoop((timestamp, frame) => {
        if (!frame) return;
        const hitResults = frame.getHitTestResults(hitTestSource);
        if (hitResults.length > 0) {
          const hit = hitResults[0];
          const pose = hit.getPose(refSpace);
          reticle.visible = true;
          reticle.matrix.fromArray(pose.transform.matrix);
          xrPrompt.textContent = 'Physical surface detected! Tap screen to place 3D category budget object.';
        } else {
          reticle.visible = false;
        }
        xrRenderer.render(xrScene, xrCamera);
      });

      session.addEventListener('end', () => {
        xrOverlay.style.display = 'none';
        currentXRSession = null;
      });
    } catch (err) {
      alert(`WebXR AR session could not be started: ${err.message}`);
      xrOverlay.style.display = 'none';
    }
  }

  startXRBtn.addEventListener('click', startWebXR);
  exitXRBtn.addEventListener('click', () => {
    if (currentXRSession) currentXRSession.end();
  });

  return {
    update(newImpact) {
      if (isDestroyed) return;
      impact = newImpact;
      theme = getAlertTheme(impact);

      hudPrice.textContent = `₹${Number(impact.proposed_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
      hudRemaining.textContent = `₹${Number(impact.after_remaining || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
      hudRemaining.style.color = theme.colorCss;
      hudUtilization.textContent = `${impact.after_utilization_pct || 0}%`;
      hudUtilization.style.color = theme.colorCss;
      hudStatus.textContent = theme.badgeText;
      hudStatus.style.color = theme.colorCss;

      // Update category 3D model if category changed
      const newCategoryKey = (impact.category_name || '').toLowerCase();
      if (currentCategoryKey !== newCategoryKey || !activeCategoryModel) {
        currentCategoryKey = newCategoryKey;
        if (activeCategoryModel) {
          cardGroup.remove(activeCategoryModel);
          disposeHierarchy(activeCategoryModel);
        }
        activeCategoryModel = buildCategory3DObject(impact.category_name, theme.colorHex);
        activeCategoryModel.position.set(0, 0.88, 0.06);
        activeCategoryModel.scale.set(0.72, 0.72, 0.72);
        cardGroup.add(activeCategoryModel);
      }

      // Refresh 3D Floating Financial Badge directly over category model
      if (floatingBadge) {
        activeCategoryModel.remove(floatingBadge);
        if (floatingBadge.userData?.texture) floatingBadge.userData.texture.dispose();
        if (floatingBadge.geometry) floatingBadge.geometry.dispose();
      }
      floatingBadge = buildFloatingBadge(impact.proposed_amount, impact.category_name, theme.colorHex);
      activeCategoryModel.add(floatingBadge);

      cardTexture.dispose();
      cardTexture = drawTexture(impact, theme);
      frontMat.map = cardTexture;
      frontMat.needsUpdate = true;

      pointLight.color.setHex(theme.colorHex);
      cardGroup.visible = true;
    },
    setVisible(bool) {
      if (isDestroyed) return;
      cardGroup.visible = Boolean(bool);
      const overlayWrapper = hostElement.querySelector('.camera-overlay-wrapper');
      if (overlayWrapper) {
        overlayWrapper.style.display = bool ? 'block' : 'none';
      }
    },
    destroy() {
      isDestroyed = true;
      if (animationId) cancelAnimationFrame(animationId);
      if (currentXRSession) currentXRSession.end();
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      cardTexture.dispose();
      renderer.dispose();
      hostElement.innerHTML = '';
    }
  };
}
