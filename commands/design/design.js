// commands/design/design.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const database = require('../../database');
let _createCanvas;
const getCreateCanvas = () => (_createCanvas ||= require('@napi-rs/canvas').createCanvas);

// Helpers for .aql

function getBotName() {
  return database.getBotSetting('botName') || 'JuneX-Ultra';
}

function getFooter() {
  return `> Powered by ${getBotName()}`;
}

function addWatermark(ctx, width, height, text = getBotName()) {
  ctx.save();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.6;
  ctx.font = 'bold 16px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2;
  ctx.strokeText(text, width / 2, height - 10);
  ctx.fillText(text, width / 2, height - 10);
  ctx.restore();
}

/**
 * Generate beautiful aquatic logo with water effects
 */
async function generateAquaLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create underwater background
  createUnderwaterBackground(ctx, width, height);
  // Add water surface effects
  addWaterSurface(ctx, width, height);
  // Create water text with liquid effects
  drawWaterText(ctx, text, width, height);
  // Add bubbles and aquatic elements
  addBubbles(ctx, width, height);
  addAquaticLife(ctx, width, height);
  // Add light rays and caustics
  addLightRays(ctx, width, height);
  addCaustics(ctx, width, height);
  // Add water distortion effects
  addWaterDistortion(ctx, width, height);
  // Add border and signature
  drawAquaticBorder(ctx, width, height);
  addAquaSignature(ctx, width, height);
  addWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create underwater background with ocean gradients
 */
function createUnderwaterBackground(ctx, width, height) {
  // Deep ocean gradient
  const oceanGradient = ctx.createLinearGradient(0, 0, 0, height);
  oceanGradient.addColorStop(0, '#006994');
  oceanGradient.addColorStop(0.3, '#005a7a');
  oceanGradient.addColorStop(0.6, '#004a66');
  oceanGradient.addColorStop(1, '#00394d');
  ctx.fillStyle = oceanGradient;
  ctx.fillRect(0, 0, width, height);
  // Add depth texture
  addOceanDepthTexture(ctx, width, height);
  // Add coral reef background elements
  addCoralReefs(ctx, width, height);
}

/**
 * Add ocean depth texture with light variations
 */
function addOceanDepthTexture(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.1;
  // Create depth noise
  for (let i = 0; i < 500; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 2 + Math.random() * 8;
    const brightness = 30 + Math.random() * 40;
    ctx.fillStyle = `rgba(${brightness}, ${brightness + 50}, ${brightness + 70}, 0.3)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  // Add depth lines
  ctx.strokeStyle = 'rgba(0, 80, 120, 0.2)';
  ctx.lineWidth = 1;
  for (let y = 50; y < height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add water surface with light effects
 */
function addWaterSurface(ctx, width, height) {
  ctx.save();
  // Water surface gradient
  const surfaceGradient = ctx.createLinearGradient(0, 0, 0, height * 0.3);
  surfaceGradient.addColorStop(0, 'rgba(0, 150, 200, 0.6)');
  surfaceGradient.addColorStop(0.5, 'rgba(0, 100, 150, 0.3)');
  surfaceGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = surfaceGradient;
  ctx.fillRect(0, 0, width, height * 0.3);
  // Water surface waves
  drawSurfaceWaves(ctx, width, height);
  // Sunlight penetration
  addSunlightPenetration(ctx, width, height);
  ctx.restore();
}

/**
 * Draw surface waves
 */
function drawSurfaceWaves(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.4;
  // Multiple wave layers
  for (let wave = 0; wave < 3; wave++) {
    const waveHeight = 5 + wave * 3;
    const waveY = height * 0.1 + wave * 15;
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.3 - wave * 0.1})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= width; x += 2) {
      const y = waveY + Math.sin(x * 0.02 + wave) * waveHeight;
      if (x === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }
  // Wave highlights
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= width; x += 3) {
    const y = height * 0.08 + Math.sin(x * 0.015) * 8;
    if (x === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Add sunlight penetration effects
 */
function addSunlightPenetration(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.2;
  // Sunlight rays from surface
  const sunlightGradient = ctx.createRadialGradient(width * 0.5, 0, 0, width * 0.5, 0, width * 0.8);
  sunlightGradient.addColorStop(0, 'rgba(255, 255, 200, 0.6)');
  sunlightGradient.addColorStop(0.5, 'rgba(200, 230, 255, 0.3)');
  sunlightGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = sunlightGradient;
  ctx.fillRect(0, 0, width, height * 0.5);
  // Individual light rays
  for (let i = 0; i < 8; i++) {
    const rayX = width * 0.2 + (i / 7) * width * 0.6;
    const rayWidth = 20 + Math.random() * 30;
    const rayGradient = ctx.createLinearGradient(rayX, 0, rayX, height);
    rayGradient.addColorStop(0, 'rgba(255, 255, 220, 0.4)');
    rayGradient.addColorStop(0.3, 'rgba(200, 230, 255, 0.2)');
    rayGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = rayGradient;
    ctx.fillRect(rayX - rayWidth / 2, 0, rayWidth, height);
  }
  ctx.restore();
}

/**
 * Draw water text with liquid effects
 */
function drawWaterText(ctx, text, width, height) {
  const centerX = width * 0.5;
  const centerY = height * 0.6;
  ctx.save();
  // Text water reflection
  ctx.shadowColor = 'rgba(0, 150, 200, 0.8)';
  ctx.shadowBlur = 30;
  // Main text with aquatic gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 100,
    centerY - 50,
    centerX + 100,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#ffffff');
  textGradient.addColorStop(0.3, '#aaddff');
  textGradient.addColorStop(0.6, '#66bbff');
  textGradient.addColorStop(1, '#3399ff');
  ctx.font = 'bold 68px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Water droplet effects on text
  addWaterDroplets(ctx, text, centerX, centerY);
  // Text outline for depth
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 2;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Inner text glow
  ctx.fillStyle = 'rgba(200, 230, 255, 0.6)';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Add water distortion to text edges
  addTextDistortion(ctx, text, centerX, centerY);
  ctx.restore();
}

/**
 * Add water droplets on text
 */
function addWaterDroplets(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 68;
  // Create droplets on text surface
  for (let i = 0; i < 20; i++) {
    const dropX = centerX - textWidth / 2 + Math.random() * textWidth;
    const dropY = centerY - textHeight / 2 + Math.random() * textHeight;
    const dropSize = 2 + Math.random() * 8;
    if (Math.random() > 0.3) {
      // Droplet highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(dropX, dropY, dropSize * 0.3, 0, Math.PI * 2);
      ctx.fill();
      // Droplet body
      const dropGradient = ctx.createRadialGradient(dropX, dropY, 0, dropX, dropY, dropSize);
      dropGradient.addColorStop(0, 'rgba(150, 200, 255, 0.8)');
      dropGradient.addColorStop(1, 'rgba(100, 150, 255, 0.4)');
      ctx.fillStyle = dropGradient;
      ctx.beginPath();
      ctx.arc(dropX, dropY, dropSize, 0, Math.PI * 2);
      ctx.fill();
      // Droplet shadow
      ctx.fillStyle = 'rgba(0, 50, 100, 0.3)';
      ctx.beginPath();
      ctx.arc(dropX + dropSize * 0.3, dropY + dropSize * 0.3, dropSize * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Add water distortion to text edges
 */
function addTextDistortion(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  // Create wavy distortion along text bottom
  for (let x = centerX - textWidth / 2; x < centerX + textWidth / 2; x += 10) {
    const waveHeight = 2 + Math.sin(x * 0.1) * 5;
    const waveY = centerY + 35 + waveHeight;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, centerY + 35);
    ctx.lineTo(x, waveY);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add bubbles of various sizes
 */
function addBubbles(ctx, width, height) {
  ctx.save();
  // Large bubbles
  for (let i = 0; i < 15; i++) {
    const bubbleX = Math.random() * width;
    const bubbleY = height * 0.2 + Math.random() * height * 0.7;
    const bubbleSize = 8 + Math.random() * 25;
    drawBubble(ctx, bubbleX, bubbleY, bubbleSize);
  }
  // Medium bubbles
  for (let i = 0; i < 30; i++) {
    const bubbleX = Math.random() * width;
    const bubbleY = height * 0.3 + Math.random() * height * 0.6;
    const bubbleSize = 4 + Math.random() * 12;
    drawBubble(ctx, bubbleX, bubbleY, bubbleSize);
  }
  // Small bubbles (many)
  for (let i = 0; i < 100; i++) {
    const bubbleX = Math.random() * width;
    const bubbleY = height * 0.4 + Math.random() * height * 0.5;
    const bubbleSize = 1 + Math.random() * 6;
    drawBubble(ctx, bubbleX, bubbleY, bubbleSize);
  }
  // Bubble streams
  addBubbleStreams(ctx, width, height);
  ctx.restore();
}

/**
 * Draw individual bubble with realistic effects
 */
function drawBubble(ctx, x, y, size) {
  // Bubble outer glow
  const bubbleGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
  bubbleGradient.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  bubbleGradient.addColorStop(0.7, 'rgba(200, 230, 255, 0.6)');
  bubbleGradient.addColorStop(1, 'rgba(150, 200, 255, 0.3)');
  ctx.fillStyle = bubbleGradient;
  ctx.beginPath();
  ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.fill();
  // Bubble highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.beginPath();
  ctx.arc(x - size * 0.3, y - size * 0.3, size * 0.4, 0, Math.PI * 2);
  ctx.fill();
  // Bubble inner reflection
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.beginPath();
  ctx.arc(x + size * 0.2, y + size * 0.2, size * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Add bubble streams rising from bottom
 */
function addBubbleStreams(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  const streams = [
    {
      x: width * 0.2,
      count: 12,
    },
    {
      x: width * 0.4,
      count: 8,
    },
    {
      x: width * 0.6,
      count: 10,
    },
    {
      x: width * 0.8,
      count: 15,
    },
  ];
  streams.forEach((stream) => {
    for (let i = 0; i < stream.count; i++) {
      const bubbleY = height * 0.7 + (i / stream.count) * height * 0.3;
      const bubbleSize = 3 + Math.random() * 8;
      const drift = (Math.random() - 0.5) * 20;
      drawBubble(ctx, stream.x + drift, bubbleY, bubbleSize);
    }
  });
  ctx.restore();
}

/**
 * Add aquatic life (fish, seaweed, etc.)
 */
function addAquaticLife(ctx, width, height) {
  ctx.save();
  // Add some fish
  for (let i = 0; i < 6; i++) {
    const fishX = width * 0.1 + Math.random() * width * 0.8;
    const fishY = height * 0.3 + Math.random() * height * 0.5;
    const fishSize = 15 + Math.random() * 20;
    const fishDirection = Math.random() > 0.5 ? 1 : -1;
    drawFish(ctx, fishX, fishY, fishSize, fishDirection);
  }
  // Add seaweed/plants
  addSeaweed(ctx, width, height);
  ctx.restore();
}

/**
 * Draw simple fish
 */
function drawFish(ctx, x, y, size, direction) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  // Fish body
  const fishGradient = ctx.createLinearGradient(x - size * direction, y, x + size * direction, y);
  fishGradient.addColorStop(0, '#ff6b6b');
  fishGradient.addColorStop(0.5, '#ff8e8e');
  fishGradient.addColorStop(1, '#ff5252');
  ctx.fillStyle = fishGradient;
  ctx.beginPath();
  ctx.ellipse(x, y, size, size * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Fish tail
  ctx.fillStyle = '#ff4444';
  ctx.beginPath();
  ctx.moveTo(x + size * direction, y);
  ctx.lineTo(x + size * 1.5 * direction, y - size * 0.5);
  ctx.lineTo(x + size * 1.5 * direction, y + size * 0.5);
  ctx.closePath();
  ctx.fill();
  // Fish eye
  ctx.fillStyle = 'black';
  ctx.beginPath();
  ctx.arc(x - size * 0.5 * direction, y, size * 0.15, 0, Math.PI * 2);
  ctx.fill();
  // Fish fin
  ctx.fillStyle = '#ff7777';
  ctx.beginPath();
  ctx.moveTo(x - size * 0.2 * direction, y - size * 0.3);
  ctx.lineTo(x + size * 0.3 * direction, y - size * 0.6);
  ctx.lineTo(x + size * 0.1 * direction, y - size * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Add seaweed and aquatic plants
 */
function addSeaweed(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  const seaweedPositions = [
    {
      x: width * 0.1,
      height: 80,
    },
    {
      x: width * 0.9,
      height: 120,
    },
    {
      x: width * 0.3,
      height: 90,
    },
    {
      x: width * 0.7,
      height: 110,
    },
  ];
  seaweedPositions.forEach((seaweed) => {
    ctx.strokeStyle = '#2e8b57';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(seaweed.x, height - 20);
    // Wavy seaweed stalk
    for (let segment = 0; segment <= 10; segment++) {
      const segmentY = height - 20 - (segment / 10) * seaweed.height;
      const waveOffset = Math.sin(segment * 0.8) * 15;
      ctx.lineTo(seaweed.x + waveOffset, segmentY);
    }
    ctx.stroke();
    // Seaweed leaves
    ctx.strokeStyle = '#3cb371';
    ctx.lineWidth = 2;
    for (let segment = 2; segment <= 8; segment += 2) {
      const segmentY = height - 20 - (segment / 10) * seaweed.height;
      const waveOffset = Math.sin(segment * 0.8) * 15;
      ctx.beginPath();
      ctx.moveTo(seaweed.x + waveOffset, segmentY);
      ctx.lineTo(seaweed.x + waveOffset + 20, segmentY - 15);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(seaweed.x + waveOffset, segmentY);
      ctx.lineTo(seaweed.x + waveOffset - 20, segmentY - 10);
      ctx.stroke();
    }
  });
  ctx.restore();
}

/**
 * Add light rays from surface
 */
function addLightRays(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.15;
  for (let i = 0; i < 5; i++) {
    const rayX = width * 0.2 + (i / 4) * width * 0.6;
    const rayWidth = 15 + Math.random() * 25;
    const rayGradient = ctx.createLinearGradient(rayX, 0, rayX, height);
    rayGradient.addColorStop(0, 'rgba(255, 255, 220, 0.6)');
    rayGradient.addColorStop(0.5, 'rgba(200, 230, 255, 0.3)');
    rayGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = rayGradient;
    ctx.fillRect(rayX - rayWidth / 2, 0, rayWidth, height);
  }
  ctx.restore();
}

/**
 * Add caustics patterns (light patterns on underwater surfaces)
 */
function addCaustics(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.1;
  // Create wavy caustics patterns
  for (let y = height * 0.3; y < height; y += 40) {
    for (let x = 0; x < width; x += 50) {
      const intensity = 0.3 + Math.sin(x * 0.02 + y * 0.01) * 0.3;
      const size = 20 + Math.sin(x * 0.03) * 10;
      ctx.fillStyle = `rgba(255, 255, 255, ${intensity})`;
      ctx.beginPath();
      ctx.arc(x + Math.sin(y * 0.02) * 10, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Add coral reef background elements
 */
function addCoralReefs(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  const corals = [
    {
      x: width * 0.05,
      y: height * 0.8,
      color: '#ff6b6b',
      size: 30,
    },
    {
      x: width * 0.15,
      y: height * 0.75,
      color: '#ffa726',
      size: 25,
    },
    {
      x: width * 0.85,
      y: height * 0.82,
      color: '#ab47bc',
      size: 35,
    },
    {
      x: width * 0.95,
      y: height * 0.78,
      color: '#26c6da',
      size: 28,
    },
  ];
  corals.forEach((coral) => {
    ctx.fillStyle = coral.color;
    // Simple coral shapes
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const branchLength = coral.size * (0.5 + Math.random() * 0.5);
      ctx.beginPath();
      ctx.moveTo(coral.x, coral.y);
      ctx.lineTo(
        coral.x + Math.cos(angle) * branchLength,
        coral.y + Math.sin(angle) * branchLength,
      );
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(
        coral.x + Math.cos(angle) * branchLength,
        coral.y + Math.sin(angle) * branchLength,
        coral.size * 0.2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  });
  ctx.restore();
}

/**
 * Add water distortion effects (ripples)
 */
function addWaterDistortion(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.05;
  // Create ripple patterns
  for (let i = 0; i < 8; i++) {
    const rippleX = Math.random() * width;
    const rippleY = Math.random() * height;
    const rippleSize = 50 + Math.random() * 100;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    // Multiple concentric ripples
    for (let ring = 0; ring < 3; ring++) {
      const ringSize = rippleSize + ring * 30;
      ctx.beginPath();
      ctx.arc(rippleX, rippleY, ringSize, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Draw aquatic-themed border
 */
function drawAquaticBorder(ctx, width, height) {
  ctx.save();
  // Water border with gradient
  const borderGradient = ctx.createLinearGradient(0, 0, width, height);
  borderGradient.addColorStop(0, '#006994');
  borderGradient.addColorStop(0.3, '#0088cc');
  borderGradient.addColorStop(0.7, '#00aaff');
  borderGradient.addColorStop(1, '#006994');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 8;
  ctx.shadowColor = 'rgba(0, 150, 255, 0.6)';
  ctx.shadowBlur = 20;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner wave border
  ctx.strokeStyle = 'rgba(200, 230, 255, 0.6)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 10;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  ctx.restore();
}

/**
 * Add aqua-themed signature
 */
function addAquaSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 110;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.fillStyle = 'rgba(150, 220, 255, 0.9)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(0, 150, 255, 0.5)';
  ctx.shadowBlur = 15;
  ctx.fillText(`by ${getBotName()}`, signatureX, signatureY);
  // Small water droplet next to signature
  const dropGradient = ctx.createRadialGradient(
    signatureX + 5,
    signatureY - 8,
    0,
    signatureX + 5,
    signatureY - 8,
    6,
  );
  dropGradient.addColorStop(0, 'rgba(150, 200, 255, 0.8)');
  dropGradient.addColorStop(1, 'rgba(100, 150, 255, 0.4)');
  ctx.fillStyle = dropGradient;
  ctx.beginPath();
  ctx.arc(signatureX + 5, signatureY - 8, 6, 0, Math.PI * 2);
  ctx.fill();
  // Droplet highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.beginPath();
  ctx.arc(signatureX + 3, signatureY - 10, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Helpers for .bl

const bloodlogoGetBotName = getBotName;

const bloodlogoGetFooter = getFooter;

const bloodlogoAddWatermark = addWatermark;

/**
 * Generate advanced blood logo with realistic gore effects
 */
async function generateAdvancedBloodLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create horror background
  createHorrorBackground(ctx, width, height);
  // Draw dripping blood text with advanced effects
  const textX = width * 0.5;
  const textY = height * 0.5;
  drawAdvancedBloodText(ctx, text, textX, textY);
  // Add realistic blood splatters
  addBloodSplatters(ctx, width, height);
  addBloodSpatterPhysics(ctx, textX, textY, text);
  // Add gore details
  addGoreDetails(ctx, width, height);
  addBloodPools(ctx, width, height);
  // Add horror elements
  addBloodyHandprints(ctx, width, height);
  addWeaponMarks(ctx, width, height);
  // Add atmospheric blood effects
  addBloodMist(ctx, width, height);
  addBloodParticles(ctx, width, height);
  // Add advanced lighting and shadows
  addBloodLighting(ctx, width, height);
  addHorrorShadows(ctx, width, height);
  // Add border and signature
  drawGoreBorder(ctx, width, height);
  addBloodSignature(ctx, width, height);
  bloodlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create horror-themed background
 */
function createHorrorBackground(ctx, width, height) {
  // Blood-stained wall gradient
  const wallGradient = ctx.createLinearGradient(0, 0, 0, height);
  wallGradient.addColorStop(0, '#2a0a0a');
  // Dark blood red
  wallGradient.addColorStop(0.3, '#3a0a0a');
  // Medium blood
  wallGradient.addColorStop(0.6, '#4a0a0a');
  // Light blood
  wallGradient.addColorStop(1, '#2a0a0a');
  // Dark blood red

  ctx.fillStyle = wallGradient;
  ctx.fillRect(0, 0, width, height);
  // Add wall texture and stains
  addWallTexture(ctx, width, height);
  addBloodStains(ctx, width, height);
}

/**
 * Add realistic wall texture
 */
function addWallTexture(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  // Wall cracks and imperfections
  for (let i = 0; i < 150; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const length = 5 + Math.random() * 25;
    const angle = Math.random() * Math.PI * 2;
    const gray = 20 + Math.random() * 15;
    ctx.strokeStyle = `rgba(${gray}, ${gray}, ${gray}, 0.4)`;
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  // Water damage and mold spots
  for (let i = 0; i < 80; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 3 + Math.random() * 12;
    const brown = 30 + Math.random() * 20;
    ctx.fillStyle = `rgba(${brown}, ${brown * 0.5}, ${brown * 0.3}, 0.3)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add blood stains on walls
 */
function addBloodStains(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.4;
  // Large blood stains
  for (let i = 0; i < 15; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 20 + Math.random() * 40;
    const stainGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
    stainGradient.addColorStop(0, 'rgba(100, 0, 0, 0.8)');
    stainGradient.addColorStop(0.7, 'rgba(80, 0, 0, 0.4)');
    stainGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = stainGradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Stain drips
    addStainDrips(ctx, x, y + size, size * 0.5);
  }
  ctx.restore();
}

/**
 * Add drip patterns from stains
 */
function addStainDrips(ctx, startX, startY, dripCount) {
  for (let i = 0; i < dripCount; i++) {
    const dripX = startX + (Math.random() - 0.5) * 30;
    const dripLength = 10 + Math.random() * 40;
    const dripWidth = 1 + Math.random() * 3;
    ctx.strokeStyle = 'rgba(80, 0, 0, 0.6)';
    ctx.lineWidth = dripWidth;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(dripX, startY);
    ctx.lineTo(dripX, startY + dripLength);
    ctx.stroke();
    // Drip bulb
    ctx.fillStyle = 'rgba(100, 0, 0, 0.7)';
    ctx.beginPath();
    ctx.arc(dripX, startY + dripLength, dripWidth * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Draw advanced blood text with realistic effects
 */
function drawAdvancedBloodText(ctx, text, centerX, centerY) {
  ctx.save();
  // Text blood glow
  ctx.shadowColor = 'rgba(150, 0, 0, 0.8)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetX = 5;
  ctx.shadowOffsetY = 5;
  // Advanced blood text gradient with coagulation
  const textGradient = ctx.createLinearGradient(
    centerX - 150,
    centerY - 60,
    centerX + 150,
    centerY + 60,
  );
  textGradient.addColorStop(0, '#8B0000');
  // Deep blood red
  textGradient.addColorStop(0.2, '#DC143C');
  // Fresh blood
  textGradient.addColorStop(0.5, '#8B0000');
  // Coagulated blood
  textGradient.addColorStop(0.8, '#DC143C');
  // Fresh blood
  textGradient.addColorStop(1, '#8B0000');
  // Deep blood red

  ctx.font = 'bold 80px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Wet blood highlights
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(220, 20, 60, 0.6)';
  ctx.fillText(text.toUpperCase(), centerX - 2, centerY - 2);
  // Blood clot texture overlay
  addBloodClotTexture(ctx, text, centerX, centerY);
  // Dripping blood effects
  addAdvancedDrippingBlood(ctx, text, centerX, centerY);
  // Blood splatter around text
  addTextSplatter(ctx, text, centerX, centerY);
  ctx.restore();
}

/**
 * Add realistic blood clot texture to text
 */
function addBloodClotTexture(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.3;
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 80;
  // Blood clot patterns
  for (let i = 0; i < 25; i++) {
    const x = centerX - textWidth / 2 + Math.random() * textWidth;
    const y = centerY - textHeight / 2 + Math.random() * textHeight;
    const size = 2 + Math.random() * 8;
    // Clot shape (irregular)
    ctx.fillStyle = 'rgba(60, 0, 0, 0.8)';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Clot highlight
    ctx.fillStyle = 'rgba(150, 0, 0, 0.6)';
    ctx.beginPath();
    ctx.arc(x - size * 0.3, y - size * 0.3, size * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Blood coagulation lines
  for (let i = 0; i < 15; i++) {
    const startX = centerX - textWidth / 2 + Math.random() * textWidth;
    const startY = centerY - textHeight / 2 + Math.random() * textHeight;
    const length = 5 + Math.random() * 20;
    const angle = Math.random() * Math.PI * 2;
    ctx.strokeStyle = 'rgba(80, 0, 0, 0.7)';
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(startX + Math.cos(angle) * length, startY + Math.sin(angle) * length);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add advanced dripping blood effects
 */
function addAdvancedDrippingBlood(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalAlpha = 0.9;
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 80;
  // Multiple drip points along text bottom
  const dripPoints = [];
  for (let i = 0; i < text.length * 3; i++) {
    dripPoints.push(centerX - textWidth / 2 + Math.random() * textWidth);
  }
  dripPoints.forEach((dripX) => {
    const dripY = centerY + textHeight / 2;
    const dripCount = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < dripCount; i++) {
      const dripLength = 20 + Math.random() * 60;
      const dripWidth = 2 + Math.random() * 4;
      const dripOffset = (Math.random() - 0.5) * 10;
      // Main drip stream
      const dripGradient = ctx.createLinearGradient(
        dripX + dripOffset,
        dripY,
        dripX + dripOffset,
        dripY + dripLength,
      );
      dripGradient.addColorStop(0, 'rgba(150, 0, 0, 0.9)');
      dripGradient.addColorStop(0.7, 'rgba(100, 0, 0, 0.7)');
      dripGradient.addColorStop(1, 'rgba(80, 0, 0, 0.5)');
      ctx.strokeStyle = dripGradient;
      ctx.lineWidth = dripWidth;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(dripX + dripOffset, dripY);
      ctx.lineTo(dripX + dripOffset, dripY + dripLength);
      ctx.stroke();
      // Drip bulb with realistic shape
      const bulbGradient = ctx.createRadialGradient(
        dripX + dripOffset,
        dripY + dripLength,
        0,
        dripX + dripOffset,
        dripY + dripLength,
        dripWidth * 2,
      );
      bulbGradient.addColorStop(0, 'rgba(180, 0, 0, 0.9)');
      bulbGradient.addColorStop(1, 'rgba(120, 0, 0, 0.6)');
      ctx.fillStyle = bulbGradient;
      ctx.beginPath();
      ctx.arc(dripX + dripOffset, dripY + dripLength, dripWidth * 1.5, 0, Math.PI * 2);
      ctx.fill();
      // Secondary drips from main drip
      if (Math.random() > 0.7) {
        const secondaryLength = 5 + Math.random() * 15;
        const secondaryX = dripX + dripOffset + (Math.random() - 0.5) * 8;
        ctx.strokeStyle = 'rgba(120, 0, 0, 0.7)';
        ctx.lineWidth = dripWidth * 0.6;
        ctx.beginPath();
        ctx.moveTo(dripX + dripOffset, dripY + dripLength * 0.7);
        ctx.lineTo(secondaryX, dripY + dripLength * 0.7 + secondaryLength);
        ctx.stroke();
      }
    }
  });
  ctx.restore();
}

/**
 * Add blood splatter around text
 */
function addTextSplatter(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalAlpha = 0.8;
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 80;
  // Impact splatters around text
  for (let i = 0; i < 30; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = textWidth * 0.3 + Math.random() * textWidth * 0.4;
    const splatterX = centerX + Math.cos(angle) * distance;
    const splatterY = centerY + Math.sin(angle) * distance;
    const splatterSize = 3 + Math.random() * 12;
    drawBloodSplatter(ctx, splatterX, splatterY, splatterSize);
  }
  ctx.restore();
}

/**
 * Add realistic blood splatters throughout scene
 */
function addBloodSplatters(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  // Large impact splatters
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 15 + Math.random() * 25;
    drawAdvancedBloodSplatter(ctx, x, y, size);
  }
  // Medium splatters
  for (let i = 0; i < 25; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 8 + Math.random() * 15;
    drawBloodSplatter(ctx, x, y, size);
  }
  // Small spatter dots
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 5;
    ctx.fillStyle = `rgba(120, 0, 0, ${0.5 + Math.random() * 0.4})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw advanced blood splatter with physics
 */
function drawAdvancedBloodSplatter(ctx, x, y, size) {
  // Main splatter body
  const splatterGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
  splatterGradient.addColorStop(0, 'rgba(180, 0, 0, 0.9)');
  splatterGradient.addColorStop(0.7, 'rgba(120, 0, 0, 0.6)');
  splatterGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = splatterGradient;
  ctx.beginPath();
  ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.fill();
  // Splatter spikes
  const spikeCount = 8 + Math.floor(Math.random() * 8);
  for (let i = 0; i < spikeCount; i++) {
    const angle = (i / spikeCount) * Math.PI * 2;
    const spikeLength = size * (0.5 + Math.random() * 0.8);
    const spikeWidth = size * (0.1 + Math.random() * 0.2);
    const spikeGradient = ctx.createLinearGradient(
      x,
      y,
      x + Math.cos(angle) * spikeLength,
      y + Math.sin(angle) * spikeLength,
    );
    spikeGradient.addColorStop(0, 'rgba(150, 0, 0, 0.8)');
    spikeGradient.addColorStop(1, 'transparent');
    ctx.strokeStyle = spikeGradient;
    ctx.lineWidth = spikeWidth;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * spikeLength, y + Math.sin(angle) * spikeLength);
    ctx.stroke();
  }
}

/**
 * Draw simple blood splatter
 */
function drawBloodSplatter(ctx, x, y, size) {
  ctx.fillStyle = `rgba(120, 0, 0, ${0.6 + Math.random() * 0.3})`;
  ctx.beginPath();
  ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.fill();
  // Add some irregularity
  for (let i = 0; i < 3; i++) {
    const angle = Math.random() * Math.PI * 2;
    const extension = size * 0.5;
    ctx.beginPath();
    ctx.arc(
      x + Math.cos(angle) * extension,
      y + Math.sin(angle) * extension,
      size * 0.3,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}

/**
 * Add blood spatter physics simulation
 */
function addBloodSpatterPhysics(ctx, textX, textY, text) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  // Blood spatter from text impact
  for (let i = 0; i < 50; i++) {
    const originX = textX - textWidth / 2 + Math.random() * textWidth;
    const originY = textY;
    const velocity = 2 + Math.random() * 4;
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI;
    const steps = 5 + Math.floor(Math.random() * 10);
    drawBloodTrajectory(ctx, originX, originY, angle, velocity, steps);
  }
  ctx.restore();
}

/**
 * Draw blood trajectory with physics
 */
function drawBloodTrajectory(ctx, startX, startY, angle, velocity, steps) {
  let x = startX;
  let y = startY;
  const gravity = 0.2;
  let currentVelocity = velocity;
  ctx.strokeStyle = `rgba(150, 0, 0, ${0.4 + Math.random() * 0.3})`;
  ctx.lineWidth = 1 + Math.random() * 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let step = 0; step < steps; step++) {
    x += Math.cos(angle) * currentVelocity;
    y += Math.sin(angle) * currentVelocity;
    // Apply gravity
    currentVelocity *= 0.9;
    // Air resistance
    angle += gravity * 0.1;
    // Gravity effect

    ctx.lineTo(x, y);
    // Random splatter at impact
    if (Math.random() > 0.8 || step === steps - 1) {
      ctx.stroke();
      drawBloodSplatter(ctx, x, y, 2 + Math.random() * 4);
      ctx.beginPath();
      ctx.moveTo(x, y);
    }
  }
  ctx.stroke();
}

/**
 * Add gore details
 */
function addGoreDetails(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  // Flesh chunks
  for (let i = 0; i < 8; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 5 + Math.random() * 15;
    drawFleshChunk(ctx, x, y, size);
  }
  // Bone fragments
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 3 + Math.random() * 8;
    drawBoneFragment(ctx, x, y, size);
  }
  ctx.restore();
}

/**
 * Draw flesh chunk
 */
function drawFleshChunk(ctx, x, y, size) {
  // Flesh color with variation
  const fleshColor = `rgba(${150 + Math.random() * 50}, ${50 + Math.random() * 30}, ${50 + Math.random() * 30}, 0.8)`;
  ctx.fillStyle = fleshColor;
  ctx.beginPath();
  ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.fill();
  // Flesh texture
  ctx.strokeStyle = `rgba(100, 30, 30, 0.6)`;
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const angle = Math.random() * Math.PI * 2;
    const length = size * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
}

/**
 * Draw bone fragment
 */
function drawBoneFragment(ctx, x, y, size) {
  ctx.fillStyle = 'rgba(240, 240, 220, 0.8)';
  ctx.strokeStyle = 'rgba(200, 200, 180, 0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(x, y, size, size * 0.5, Math.random() * Math.PI, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Bone marrow
  ctx.fillStyle = 'rgba(180, 180, 160, 0.6)';
  ctx.beginPath();
  ctx.ellipse(x, y, size * 0.6, size * 0.3, Math.random() * Math.PI, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Add blood pools
 */
function addBloodPools(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  for (let i = 0; i < 6; i++) {
    const x = Math.random() * width;
    const y = height * 0.8 + Math.random() * height * 0.2;
    const size = 20 + Math.random() * 40;
    drawBloodPool(ctx, x, y, size);
  }
  ctx.restore();
}

/**
 * Draw blood pool with reflection
 */
function drawBloodPool(ctx, x, y, size) {
  // Blood pool gradient
  const poolGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
  poolGradient.addColorStop(0, 'rgba(100, 0, 0, 0.8)');
  poolGradient.addColorStop(0.5, 'rgba(80, 0, 0, 0.6)');
  poolGradient.addColorStop(1, 'rgba(60, 0, 0, 0.3)');
  ctx.fillStyle = poolGradient;
  ctx.beginPath();
  ctx.ellipse(x, y, size, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  // Pool highlight (blood surface)
  const highlightGradient = ctx.createLinearGradient(x - size, y, x + size, y);
  highlightGradient.addColorStop(0, 'rgba(150, 0, 0, 0.3)');
  highlightGradient.addColorStop(0.5, 'rgba(180, 0, 0, 0.5)');
  highlightGradient.addColorStop(1, 'rgba(150, 0, 0, 0.3)');
  ctx.fillStyle = highlightGradient;
  ctx.beginPath();
  ctx.ellipse(x, y - size * 0.1, size * 0.8, size * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Add bloody handprints
 */
function addBloodyHandprints(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 4; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 30 + Math.random() * 20;
    const rotation = Math.random() * Math.PI * 2;
    drawBloodyHandprint(ctx, x, y, size, rotation);
  }
  ctx.restore();
}

/**
 * Draw bloody handprint
 */
function drawBloodyHandprint(ctx, x, y, size, rotation) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.fillStyle = 'rgba(120, 0, 0, 0.7)';
  // Palm
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.3, size * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Fingers
  const fingerAngles = [-0.8, -0.4, 0, 0.4, 0.8];
  fingerAngles.forEach((angle) => {
    const fingerX = Math.cos(angle) * size * 0.5;
    const fingerY = Math.sin(angle) * size * 0.5;
    ctx.beginPath();
    ctx.ellipse(fingerX, fingerY, size * 0.1, size * 0.25, angle, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add weapon marks
 */
function addWeaponMarks(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.4;
  // Knife slashes
  for (let i = 0; i < 8; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const length = 20 + Math.random() * 40;
    const angle = Math.random() * Math.PI * 2;
    ctx.strokeStyle = 'rgba(80, 0, 0, 0.6)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  // Bullet holes
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 3 + Math.random() * 6;
    ctx.fillStyle = 'rgba(40, 40, 40, 0.8)';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Blood around bullet hole
    ctx.fillStyle = 'rgba(100, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.arc(x, y, size * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add blood mist atmosphere
 */
function addBloodMist(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 50 + Math.random() * 100;
    const mistGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
    mistGradient.addColorStop(0, 'rgba(100, 0, 0, 0.4)');
    mistGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = mistGradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add blood particles floating in air
 */
function addBloodParticles(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 3;
    const alpha = 0.4 + Math.random() * 0.4;
    ctx.fillStyle = `rgba(120, 0, 0, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Particle trail
    const trailLength = 2 + Math.random() * 6;
    const trailAngle = Math.random() * Math.PI * 2;
    ctx.strokeStyle = `rgba(100, 0, 0, ${alpha * 0.5})`;
    ctx.lineWidth = size * 0.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(trailAngle) * trailLength, y + Math.sin(trailAngle) * trailLength);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add blood lighting effects
 */
function addBloodLighting(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.2;
  // Blood-red light spots
  for (let i = 0; i < 3; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height * 0.3;
    const size = 60 + Math.random() * 80;
    const lightGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
    lightGradient.addColorStop(0, 'rgba(255, 0, 0, 0.3)');
    lightGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = lightGradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add horror shadows
 */
function addHorrorShadows(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  // Corner shadows
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width * 0.3, 0);
  ctx.lineTo(0, height * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(width, 0);
  ctx.lineTo(width * 0.7, 0);
  ctx.lineTo(width, height * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(width * 0.3, height);
  ctx.lineTo(0, height * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(width, height);
  ctx.lineTo(width * 0.7, height);
  ctx.lineTo(width, height * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draw gore-themed border
 */
function drawGoreBorder(ctx, width, height) {
  ctx.save();
  // Blood border gradient
  const borderGradient = ctx.createLinearGradient(0, 0, width, 0);
  borderGradient.addColorStop(0, '#8B0000');
  borderGradient.addColorStop(0.3, '#DC143C');
  borderGradient.addColorStop(0.5, '#8B0000');
  borderGradient.addColorStop(0.7, '#DC143C');
  borderGradient.addColorStop(1, '#8B0000');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 10;
  ctx.shadowColor = 'rgba(150, 0, 0, 0.6)';
  ctx.shadowBlur = 20;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner gore border
  ctx.strokeStyle = 'rgba(150, 0, 0, 0.6)';
  ctx.lineWidth = 3;
  ctx.shadowBlur = 15;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Add blood drip corners
  addBloodCorners(ctx, width, height);
  ctx.restore();
}

/**
 * Add blood drip corners
 */
function addBloodCorners(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.8;
  const corners = [
    {
      x: 30,
      y: 30,
    },
    {
      x: width - 30,
      y: 30,
    },
    {
      x: 30,
      y: height - 30,
    },
    {
      x: width - 30,
      y: height - 30,
    },
  ];
  corners.forEach((corner) => {
    // Blood drop
    const dropGradient = ctx.createRadialGradient(corner.x, corner.y, 0, corner.x, corner.y, 8);
    dropGradient.addColorStop(0, 'rgba(180, 0, 0, 0.9)');
    dropGradient.addColorStop(1, 'rgba(120, 0, 0, 0.6)');
    ctx.fillStyle = dropGradient;
    ctx.beginPath();
    ctx.arc(corner.x, corner.y, 8, 0, Math.PI * 2);
    ctx.fill();
    // Blood drip from corner
    ctx.strokeStyle = 'rgba(150, 0, 0, 0.8)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(corner.x, corner.y);
    ctx.lineTo(corner.x, corner.y + 15);
    ctx.stroke();
  });
  ctx.restore();
}

/**
 * Add blood-themed signature
 */
function addBloodSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 110;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.fillStyle = 'rgba(150, 0, 0, 0.9)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(100, 0, 0, 0.6)';
  ctx.shadowBlur = 10;
  ctx.fillText(`by ${bloodlogoGetBotName()}`, signatureX, signatureY);
  // Small blood drop next to signature
  const dropGradient = ctx.createRadialGradient(
    signatureX + 5,
    signatureY - 8,
    0,
    signatureX + 5,
    signatureY - 8,
    4,
  );
  dropGradient.addColorStop(0, 'rgba(180, 0, 0, 0.9)');
  dropGradient.addColorStop(1, 'rgba(120, 0, 0, 0.6)');
  ctx.fillStyle = dropGradient;
  ctx.beginPath();
  ctx.arc(signatureX + 5, signatureY - 8, 4, 0, Math.PI * 2);
  ctx.fill();
  // Blood drip from drop
  ctx.strokeStyle = 'rgba(150, 0, 0, 0.8)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(signatureX + 5, signatureY - 4);
  ctx.lineTo(signatureX + 5, signatureY - 1);
  ctx.stroke();
  ctx.restore();
}

// Helpers for .brl

const bronzelogoGetBotName = getBotName;

const bronzelogoGetFooter = getFooter;

const bronzelogoAddWatermark = addWatermark;

/**
 * Generate authentic bronze metallic logo with patina
 */
async function generateBronzeLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create aged parchment-like background
  ctx.fillStyle = '#2a1e0f';
  ctx.fillRect(0, 0, width, height);
  // Add antique background texture
  drawAntiqueBackground(ctx, width, height);
  // Create realistic bronze gradient (warm brown-copper tones)
  const bronzeGradient = ctx.createLinearGradient(0, 100, 0, 300);
  bronzeGradient.addColorStop(0, '#CD7F32');
  // Bright bronze
  bronzeGradient.addColorStop(0.15, '#B87333');
  // Classic bronze
  bronzeGradient.addColorStop(0.3, '#A65A29');
  // Medium bronze
  bronzeGradient.addColorStop(0.45, '#8B4513');
  // Saddle brown bronze
  bronzeGradient.addColorStop(0.6, '#654321');
  // Dark bronze
  bronzeGradient.addColorStop(0.75, '#5D4037');
  // Brown shadow
  bronzeGradient.addColorStop(0.9, '#4E342E');
  // Dark shadow
  bronzeGradient.addColorStop(1, '#3E2723');
  // Deep shadow

  // Main text with aged bronze effect
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Create weathered bronze 3D effect
  createBronze3DEffect(ctx, text, width, height, bronzeGradient);
  // Add bronze patina and oxidation
  addBronzePatina(ctx, text, width, height);
  // Add metallic highlights
  addBronzeHighlights(ctx, text, width, height);
  // Add aged border
  drawAgedBorder(ctx, width, height);
  // Add texture and weathering
  addBronzeTexture(ctx, width, height);
  bronzelogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw antique background texture
 */
function drawAntiqueBackground(ctx, width, height) {
  // Create aged paper texture
  const paperGradient = ctx.createLinearGradient(0, 0, width, height);
  paperGradient.addColorStop(0, '#3a2c1a');
  paperGradient.addColorStop(0.5, '#2a1e0f');
  paperGradient.addColorStop(1, '#1a140a');
  ctx.fillStyle = paperGradient;
  ctx.fillRect(0, 0, width, height);
  // Add paper fiber texture
  ctx.strokeStyle = 'rgba(90, 70, 40, 0.1)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 200; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const length = 20 + Math.random() * 50;
    const angle = Math.random() * Math.PI;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  // Add aged spots and stains
  ctx.fillStyle = 'rgba(60, 45, 20, 0.3)';
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 5 + Math.random() * 15;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Create weathered bronze 3D effect
 */
function createBronze3DEffect(ctx, text, width, height, bronzeGradient) {
  const centerX = width / 2;
  const centerY = height / 2;
  const depth = 8;
  // Deep shadow layers for aged look
  for (let i = depth; i > 0; i--) {
    const offset = i * 1.5;
    const alpha = 0.08 + (i / depth) * 0.25;
    const brownTone = 30 - i * 3;
    ctx.fillStyle = `rgba(${brownTone}, ${brownTone - 10}, ${brownTone - 20}, ${alpha})`;
    ctx.fillText(text.toUpperCase(), centerX + offset, centerY + offset);
  }
  // Main bronze text
  ctx.fillStyle = bronzeGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Aged edge effect
  ctx.strokeStyle = 'rgba(139, 69, 19, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
}

/**
 * Add bronze patina and oxidation effects
 */
function addBronzePatina(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  // Green patina (copper oxidation)
  const patinaGradient = ctx.createLinearGradient(
    centerX - 200,
    centerY + 30,
    centerX + 200,
    centerY - 20,
  );
  patinaGradient.addColorStop(0, 'rgba(83, 130, 85, 0.3)');
  // Verdigris green
  patinaGradient.addColorStop(0.3, 'rgba(67, 111, 77, 0.4)');
  // Aged green
  patinaGradient.addColorStop(0.6, 'rgba(53, 94, 59, 0.3)');
  // Dark patina
  patinaGradient.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = patinaGradient;
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Blue patina spots (copper carbonate)
  ctx.globalCompositeOperation = 'source-over';
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  const patinaSpots = [
    {
      x: -0.35,
      y: 0.2,
      size: 8,
      alpha: 0.4,
    },
    {
      x: -0.15,
      y: -0.1,
      size: 6,
      alpha: 0.3,
    },
    {
      x: 0.1,
      y: 0.3,
      size: 10,
      alpha: 0.5,
    },
    {
      x: 0.3,
      y: -0.2,
      size: 7,
      alpha: 0.4,
    },
    {
      x: 0.4,
      y: 0.1,
      size: 5,
      alpha: 0.3,
    },
  ];
  patinaSpots.forEach((spot) => {
    const x = centerX + (spot.x * textWidth) / 2;
    const y = centerY + spot.y * 40;
    // Verdigris blue-green color
    ctx.fillStyle = `rgba(64, 130, 109, ${spot.alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, spot.size, 0, Math.PI * 2);
    ctx.fill();
    // Add texture to patina spots
    ctx.fillStyle = `rgba(83, 150, 120, ${spot.alpha * 0.7})`;
    ctx.beginPath();
    ctx.arc(x - spot.size * 0.3, y - spot.size * 0.3, spot.size * 0.5, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add bronze metallic highlights
 */
function addBronzeHighlights(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  // Warm bronze highlights
  const highlightGradient = ctx.createLinearGradient(
    centerX - 250,
    centerY - 50,
    centerX + 250,
    centerY - 10,
  );
  highlightGradient.addColorStop(0, 'rgba(255, 215, 0, 0.4)');
  // Gold highlight
  highlightGradient.addColorStop(0.3, 'rgba(255, 200, 100, 0.3)');
  // Warm bronze
  highlightGradient.addColorStop(0.6, 'rgba(205, 170, 80, 0.2)');
  // Medium bronze
  highlightGradient.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = highlightGradient;
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY - 2);
  // Reset for specular highlights
  ctx.globalCompositeOperation = 'source-over';
  // Add worn metal highlights
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  const highlightPoints = [
    {
      x: -0.3,
      y: -0.35,
      size: 4,
      alpha: 0.6,
    },
    {
      x: -0.1,
      y: -0.4,
      size: 5,
      alpha: 0.7,
    },
    {
      x: 0.15,
      y: -0.35,
      size: 3,
      alpha: 0.5,
    },
    {
      x: 0.35,
      y: -0.3,
      size: 4,
      alpha: 0.6,
    },
  ];
  highlightPoints.forEach((point) => {
    const x = centerX + (point.x * textWidth) / 2;
    const y = centerY + point.y * 45;
    ctx.fillStyle = `rgba(255, 230, 150, ${point.alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, point.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw aged bronze border
 */
function drawAgedBorder(ctx, width, height) {
  // Outer bronze border
  const borderGradient = ctx.createLinearGradient(0, 0, width, height);
  borderGradient.addColorStop(0, '#CD7F32');
  borderGradient.addColorStop(0.3, '#B87333');
  borderGradient.addColorStop(0.5, '#8B4513');
  borderGradient.addColorStop(0.7, '#B87333');
  borderGradient.addColorStop(1, '#CD7F32');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 8;
  ctx.shadowColor = 'rgba(139, 69, 19, 0.5)';
  ctx.shadowBlur = 15;
  ctx.strokeRect(18, 18, width - 36, height - 36);
  // Inner aged line
  ctx.strokeStyle = 'rgba(139, 69, 19, 0.4)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(30, 30, width - 60, height - 60);
  // Add corner rivets (common in bronze work)
  drawBronzeRivets(ctx, width, height);
}

/**
 * Draw bronze rivets at corners
 */
function drawBronzeRivets(ctx, width, height) {
  ctx.fillStyle = '#B87333';
  const rivetPositions = [
    {
      x: 30,
      y: 30,
    },
    {
      x: width - 30,
      y: 30,
    },
    {
      x: 30,
      y: height - 30,
    },
    {
      x: width - 30,
      y: height - 30,
    },
  ];
  rivetPositions.forEach((pos) => {
    // Rivet base
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 6, 0, Math.PI * 2);
    ctx.fill();
    // Rivet highlight
    ctx.fillStyle = 'rgba(255, 215, 0, 0.6)';
    ctx.beginPath();
    ctx.arc(pos.x - 2, pos.y - 2, 2, 0, Math.PI * 2);
    ctx.fill();
    // Reset color
    ctx.fillStyle = '#B87333';
  });
}

/**
 * Add bronze texture and weathering
 */
function addBronzeTexture(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  // Add casting texture (bronze is often cast)
  for (let i = 0; i < 100; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 0.5 + Math.random() * 2;
    ctx.fillStyle = `rgba(${180 + Math.random() * 40}, ${120 + Math.random() * 30}, ${50 + Math.random() * 20}, 0.8)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  // Add scratches and wear marks
  ctx.strokeStyle = 'rgba(139, 69, 19, 0.4)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 30; i++) {
    const x1 = Math.random() * width;
    const y1 = Math.random() * height;
    const length = 10 + Math.random() * 40;
    const angle = Math.random() * Math.PI;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + Math.cos(angle) * length, y1 + Math.sin(angle) * length);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Alternative: Simple bronze logo
 */

// Helpers for .chl

const chromelogoGetBotName = getBotName;

const chromelogoGetFooter = getFooter;

const chromelogoAddWatermark = addWatermark;

/**
 * Generate realistic chrome reflective logo
 */
async function generateChromeLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create gradient background for chrome reflections
  const bgGradient = ctx.createLinearGradient(0, 0, width, height);
  bgGradient.addColorStop(0, '#2a2a2a');
  bgGradient.addColorStop(0.5, '#1a1a1a');
  bgGradient.addColorStop(1, '#0a0a0a');
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, width, height);
  // Add environment for chrome reflections
  drawChromeEnvironment(ctx, width, height);
  // Create realistic chrome gradient (high contrast for mirror effect)
  const chromeGradient = ctx.createLinearGradient(0, 80, 0, 320);
  chromeGradient.addColorStop(0, '#FFFFFF');
  // Bright highlight
  chromeGradient.addColorStop(0.1, '#F0F0F0');
  // Light chrome
  chromeGradient.addColorStop(0.2, '#D0D0D0');
  // Medium light
  chromeGradient.addColorStop(0.35, '#A0A0A0');
  // Mid chrome
  chromeGradient.addColorStop(0.5, '#707070');
  // Medium dark
  chromeGradient.addColorStop(0.65, '#404040');
  // Dark chrome
  chromeGradient.addColorStop(0.8, '#202020');
  // Very dark
  chromeGradient.addColorStop(0.9, '#000000');
  // Black shadow
  chromeGradient.addColorStop(1, '#303030');
  // Dark base

  // Main text with chrome reflection effect
  ctx.font = 'bold 88px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Create chrome reflection effect
  createChromeReflectionEffect(ctx, text, width, height, chromeGradient);
  // Add chrome-specific highlights and reflections
  addChromeHighlights(ctx, text, width, height);
  // Add reflective border
  drawChromeBorder(ctx, width, height);
  // Add light sources for reflection
  addLightSources(ctx, width, height);
  // Add chrome surface imperfections
  addChromeImperfections(ctx, width, height);
  chromelogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw environment for chrome reflections
 */
function drawChromeEnvironment(ctx, width, height) {
  // Add light sources in the background for reflection
  const lightSources = [
    {
      x: width * 0.2,
      y: height * 0.3,
      size: 80,
      color: 'rgba(255, 255, 255, 0.1)',
    },
    {
      x: width * 0.8,
      y: height * 0.2,
      size: 60,
      color: 'rgba(255, 255, 255, 0.08)',
    },
    {
      x: width * 0.3,
      y: height * 0.7,
      size: 70,
      color: 'rgba(255, 255, 255, 0.06)',
    },
    {
      x: width * 0.7,
      y: height * 0.6,
      size: 50,
      color: 'rgba(255, 255, 255, 0.05)',
    },
  ];
  lightSources.forEach((light) => {
    const gradient = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, light.size);
    gradient.addColorStop(0, light.color);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(light.x, light.y, light.size, 0, Math.PI * 2);
    ctx.fill();
  });
  // Add subtle grid for reflection reference
  ctx.strokeStyle = 'rgba(100, 100, 100, 0.1)';
  ctx.lineWidth = 1;
  // Horizontal grid lines
  for (let y = 0; y < height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  // Vertical grid lines
  for (let x = 0; x < width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
}

/**
 * Create chrome reflection effect
 */
function createChromeReflectionEffect(ctx, text, width, height, chromeGradient) {
  const centerX = width / 2;
  const centerY = height / 2;
  // Base shadow for depth
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetX = 8;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.fillText(text.toUpperCase(), centerX + 5, centerY + 5);
  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  // Main chrome text
  ctx.fillStyle = chromeGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Add edge reflection
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 1;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
}

/**
 * Add chrome-specific highlights (mirror-like reflections)
 */
function addChromeHighlights(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  // Primary highlight (strong white reflection)
  const primaryHighlight = ctx.createLinearGradient(
    centerX - 300,
    centerY - 80,
    centerX + 300,
    centerY - 20,
  );
  primaryHighlight.addColorStop(0, 'rgba(255, 255, 255, 0)');
  primaryHighlight.addColorStop(0.2, 'rgba(255, 255, 255, 0.8)');
  primaryHighlight.addColorStop(0.4, 'rgba(255, 255, 255, 0.9)');
  primaryHighlight.addColorStop(0.6, 'rgba(255, 255, 255, 0.7)');
  primaryHighlight.addColorStop(0.8, 'rgba(255, 255, 255, 0.3)');
  primaryHighlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = primaryHighlight;
  ctx.font = 'bold 88px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY - 2);
  // Secondary highlights (spot reflections)
  ctx.globalCompositeOperation = 'source-over';
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  // Add multiple reflection spots
  const reflectionSpots = [
    {
      x: -0.35,
      y: -0.4,
      size: 6,
      alpha: 0.9,
    },
    {
      x: -0.15,
      y: -0.45,
      size: 8,
      alpha: 0.8,
    },
    {
      x: 0.05,
      y: -0.4,
      size: 7,
      alpha: 0.85,
    },
    {
      x: 0.25,
      y: -0.45,
      size: 6,
      alpha: 0.8,
    },
    {
      x: 0.4,
      y: -0.35,
      size: 5,
      alpha: 0.7,
    },
  ];
  reflectionSpots.forEach((spot) => {
    const x = centerX + (spot.x * textWidth) / 2;
    const y = centerY + spot.y * 45;
    ctx.fillStyle = `rgba(255, 255, 255, ${spot.alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, spot.size, 0, Math.PI * 2);
    ctx.fill();
    // Add bloom to reflection spots
    ctx.shadowColor = 'rgba(255, 255, 255, 0.6)';
    ctx.shadowBlur = 10;
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw reflective chrome border
 */
function drawChromeBorder(ctx, width, height) {
  // Outer chrome border with high contrast
  const chromeBorder = ctx.createLinearGradient(0, 0, width, height);
  chromeBorder.addColorStop(0, '#FFFFFF');
  chromeBorder.addColorStop(0.15, '#E0E0E0');
  chromeBorder.addColorStop(0.3, '#A0A0A0');
  chromeBorder.addColorStop(0.5, '#404040');
  chromeBorder.addColorStop(0.7, '#A0A0A0');
  chromeBorder.addColorStop(0.85, '#E0E0E0');
  chromeBorder.addColorStop(1, '#FFFFFF');
  ctx.strokeStyle = chromeBorder;
  ctx.lineWidth = 8;
  ctx.shadowColor = 'rgba(255, 255, 255, 0.3)';
  ctx.shadowBlur = 15;
  ctx.strokeRect(12, 12, width - 24, height - 24);
  // Inner reflective line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(25, 25, width - 50, height - 50);
  // Corner chrome accents
  drawChromeCorners(ctx, width, height);
}

/**
 * Draw chrome corner accents
 */
function drawChromeCorners(ctx, width, height) {
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = 3;
  const cornerSize = 35;
  // Chrome corner design (angled)
  // Top-left
  ctx.beginPath();
  ctx.moveTo(20, 20 + cornerSize);
  ctx.lineTo(20, 20);
  ctx.lineTo(20 + cornerSize, 20);
  ctx.stroke();
  // Top-right
  ctx.beginPath();
  ctx.moveTo(width - 20 - cornerSize, 20);
  ctx.lineTo(width - 20, 20);
  ctx.lineTo(width - 20, 20 + cornerSize);
  ctx.stroke();
  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(20, height - 20 - cornerSize);
  ctx.lineTo(20, height - 20);
  ctx.lineTo(20 + cornerSize, height - 20);
  ctx.stroke();
  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(width - 20 - cornerSize, height - 20);
  ctx.lineTo(width - 20, height - 20);
  ctx.lineTo(width - 20, height - 20 - cornerSize);
  ctx.stroke();
}

/**
 * Add light sources for reflection
 */
function addLightSources(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  // Add lens flare effects
  const flares = [
    {
      x: width * 0.25,
      y: height * 0.25,
      size: 15,
    },
    {
      x: width * 0.75,
      y: height * 0.3,
      size: 12,
    },
    {
      x: width * 0.35,
      y: height * 0.7,
      size: 10,
    },
    {
      x: width * 0.65,
      y: height * 0.65,
      size: 8,
    },
  ];
  flares.forEach((flare) => {
    const gradient = ctx.createRadialGradient(
      flare.x,
      flare.y,
      0,
      flare.x,
      flare.y,
      flare.size * 3,
    );
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
    gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.3)');
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(flare.x, flare.y, flare.size * 3, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add chrome surface imperfections (subtle scratches/dust)
 */
function addChromeImperfections(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.1;
  // Add subtle scratches
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 0.5;
  for (let i = 0; i < 20; i++) {
    const x1 = Math.random() * width;
    const y1 = Math.random() * height;
    const length = 10 + Math.random() * 30;
    const angle = Math.random() * Math.PI;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + Math.cos(angle) * length, y1 + Math.sin(angle) * length);
    ctx.stroke();
  }
  // Add dust particles
  ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 1.5;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Alternative: Simple chrome logo
 */

// Helpers for .col

const copperlogoGetBotName = getBotName;

const copperlogoGetFooter = getFooter;

const copperlogoAddWatermark = addWatermark;

/**
 * Generate warm copper metallic logo with natural patina
 */
async function generateCopperLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create warm earthy background
  ctx.fillStyle = '#2a1a0a';
  ctx.fillRect(0, 0, width, height);
  // Add natural background texture
  drawNaturalBackground(ctx, width, height);
  // Create realistic copper gradient (warm orange-brown tones)
  const copperGradient = ctx.createLinearGradient(0, 100, 0, 300);
  copperGradient.addColorStop(0, '#FFD700');
  // Bright copper
  copperGradient.addColorStop(0.15, '#E6B800');
  // Light copper
  copperGradient.addColorStop(0.3, '#CD7F32');
  // Pure copper
  copperGradient.addColorStop(0.45, '#B87333');
  // Classic copper
  copperGradient.addColorStop(0.6, '#A65A29');
  // Medium copper
  copperGradient.addColorStop(0.75, '#8B4513');
  // Dark copper
  copperGradient.addColorStop(0.9, '#654321');
  // Shadow copper
  copperGradient.addColorStop(1, '#4E3524');
  // Deep shadow

  // Main text with warm copper effect
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Create natural copper 3D effect
  createCopper3DEffect(ctx, text, width, height, copperGradient);
  // Add copper-specific highlights and patina
  addCopperHighlights(ctx, text, width, height);
  // Add natural patina effects
  addCopperPatina(ctx, text, width, height);
  // Add warm border
  drawCopperBorder(ctx, width, height);
  // Add hammered metal texture
  addHammeredTexture(ctx, width, height);
  // Add June-X signature
  addSignature(ctx, width, height);
  copperlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw natural earthy background
 */
function drawNaturalBackground(ctx, width, height) {
  // Create warm earthy gradient
  const radialGradient = ctx.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 1.5,
  );
  radialGradient.addColorStop(0, '#3a2a1a');
  radialGradient.addColorStop(0.4, '#2a1a0a');
  radialGradient.addColorStop(0.8, '#1a0a00');
  radialGradient.addColorStop(1, '#0a0500');
  ctx.fillStyle = radialGradient;
  ctx.fillRect(0, 0, width, height);
  // Add natural texture (like earth or stone)
  ctx.strokeStyle = 'rgba(120, 80, 40, 0.1)';
  ctx.lineWidth = 1;
  // Organic texture lines
  for (let i = 0; i < 150; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const length = 15 + Math.random() * 35;
    const angle = Math.random() * Math.PI * 2;
    const curve = (Math.random() - 0.5) * 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(angle) * length * 0.5 + curve * 20,
      y + Math.sin(angle) * length * 0.5 + curve * 20,
      x + Math.cos(angle) * length,
      y + Math.sin(angle) * length,
    );
    ctx.stroke();
  }
  // Add mineral specks
  ctx.fillStyle = 'rgba(200, 150, 50, 0.2)';
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 3;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Create natural copper 3D effect
 */
function createCopper3DEffect(ctx, text, width, height, copperGradient) {
  const centerX = width / 2;
  const centerY = height / 2;
  const depth = 8;
  // Warm shadow layers for natural depth
  for (let i = depth; i > 0; i--) {
    const offset = i * 1.5;
    const alpha = 0.08 + (i / depth) * 0.25;
    const brownTone = 80 - i * 8;
    ctx.fillStyle = `rgba(${brownTone}, ${brownTone - 20}, ${brownTone - 40}, ${alpha})`;
    ctx.fillText(text.toUpperCase(), centerX + offset, centerY + offset);
  }
  // Main copper text with warm glow
  ctx.fillStyle = copperGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Natural edge glow
  ctx.strokeStyle = 'rgba(255, 200, 100, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
}

/**
 * Add copper-specific highlights (warm golden reflections)
 */
function addCopperHighlights(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  // Primary copper highlight (warm golden)
  const primaryHighlight = ctx.createLinearGradient(
    centerX - 250,
    centerY - 50,
    centerX + 250,
    centerY - 10,
  );
  primaryHighlight.addColorStop(0, 'rgba(255, 255, 200, 0)');
  primaryHighlight.addColorStop(0.3, 'rgba(255, 255, 150, 0.6)');
  primaryHighlight.addColorStop(0.5, 'rgba(255, 255, 100, 0.7)');
  primaryHighlight.addColorStop(0.7, 'rgba(255, 255, 150, 0.5)');
  primaryHighlight.addColorStop(1, 'rgba(255, 255, 200, 0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = primaryHighlight;
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY - 2);
  // Reset for specular highlights
  ctx.globalCompositeOperation = 'source-over';
  // Add warm copper reflection points
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  const reflectionPoints = [
    {
      x: -0.35,
      y: -0.35,
      size: 5,
      alpha: 0.8,
      color: 'rgba(255, 230, 100, 0.9)',
    },
    {
      x: -0.15,
      y: -0.4,
      size: 6,
      alpha: 0.9,
      color: 'rgba(255, 220, 80, 0.9)',
    },
    {
      x: 0.05,
      y: -0.35,
      size: 4,
      alpha: 0.7,
      color: 'rgba(255, 240, 120, 0.8)',
    },
    {
      x: 0.25,
      y: -0.4,
      size: 5,
      alpha: 0.8,
      color: 'rgba(255, 230, 100, 0.9)',
    },
    {
      x: 0.4,
      y: -0.3,
      size: 3,
      alpha: 0.6,
      color: 'rgba(255, 240, 130, 0.7)',
    },
  ];
  reflectionPoints.forEach((point) => {
    const x = centerX + (point.x * textWidth) / 2;
    const y = centerY + point.y * 45;
    ctx.fillStyle = point.color.replace(')', `, ${point.alpha})`).replace('a(', 'a(');
    ctx.beginPath();
    ctx.arc(x, y, point.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add natural copper patina effects
 */
function addCopperPatina(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  // Green patina (verdigris)
  const patinaGradient = ctx.createLinearGradient(
    centerX - 200,
    centerY + 40,
    centerX + 200,
    centerY - 30,
  );
  patinaGradient.addColorStop(0, 'rgba(83, 130, 85, 0.2)');
  // Light verdigris
  patinaGradient.addColorStop(0.4, 'rgba(67, 111, 77, 0.3)');
  // Medium patina
  patinaGradient.addColorStop(0.7, 'rgba(53, 94, 59, 0.2)');
  // Dark patina
  patinaGradient.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = patinaGradient;
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Blue patina spots (copper carbonate)
  ctx.globalCompositeOperation = 'source-over';
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  const patinaSpots = [
    {
      x: -0.3,
      y: 0.25,
      size: 8,
      alpha: 0.4,
      color: 'rgba(64, 130, 109, 0.5)',
    },
    {
      x: -0.1,
      y: -0.15,
      size: 6,
      alpha: 0.3,
      color: 'rgba(72, 140, 120, 0.4)',
    },
    {
      x: 0.15,
      y: 0.35,
      size: 10,
      alpha: 0.5,
      color: 'rgba(60, 125, 105, 0.6)',
    },
    {
      x: 0.35,
      y: -0.25,
      size: 7,
      alpha: 0.4,
      color: 'rgba(68, 135, 115, 0.5)',
    },
    {
      x: 0.45,
      y: 0.15,
      size: 5,
      alpha: 0.3,
      color: 'rgba(76, 145, 125, 0.4)',
    },
  ];
  patinaSpots.forEach((spot) => {
    const x = centerX + (spot.x * textWidth) / 2;
    const y = centerY + spot.y * 40;
    ctx.fillStyle = spot.color.replace(')', `, ${spot.alpha})`).replace('a(', 'a(');
    ctx.beginPath();
    ctx.arc(x, y, spot.size, 0, Math.PI * 2);
    ctx.fill();
    // Add texture to patina spots
    ctx.fillStyle = spot.color.replace(')', `, ${spot.alpha * 0.7})`).replace('a(', 'a(');
    ctx.beginPath();
    ctx.arc(x - spot.size * 0.3, y - spot.size * 0.3, spot.size * 0.5, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw warm copper border
 */
function drawCopperBorder(ctx, width, height) {
  // Outer copper border with warm gradient
  const copperBorder = ctx.createLinearGradient(0, 0, width, height);
  copperBorder.addColorStop(0, '#FFD700');
  copperBorder.addColorStop(0.25, '#E6B800');
  copperBorder.addColorStop(0.5, '#B87333');
  copperBorder.addColorStop(0.75, '#E6B800');
  copperBorder.addColorStop(1, '#FFD700');
  ctx.strokeStyle = copperBorder;
  ctx.lineWidth = 8;
  ctx.shadowColor = 'rgba(184, 115, 51, 0.5)';
  ctx.shadowBlur = 15;
  ctx.strokeRect(18, 18, width - 36, height - 36);
  // Inner warm line
  ctx.strokeStyle = 'rgba(255, 200, 100, 0.4)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(30, 30, width - 60, height - 60);
  // Add copper rivets
  drawCopperRivets(ctx, width, height);
}

/**
 * Draw copper rivets
 */
function drawCopperRivets(ctx, width, height) {
  ctx.fillStyle = '#B87333';
  const rivetPositions = [
    {
      x: 35,
      y: 35,
    },
    {
      x: width - 35,
      y: 35,
    },
    {
      x: 35,
      y: height - 35,
    },
    {
      x: width - 35,
      y: height - 35,
    },
    {
      x: width / 2,
      y: 35,
    },
    {
      x: width / 2,
      y: height - 35,
    },
  ];
  rivetPositions.forEach((pos) => {
    // Rivet base
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 6, 0, Math.PI * 2);
    ctx.fill();
    // Rivet highlight (warm copper)
    ctx.fillStyle = 'rgba(255, 215, 0, 0.6)';
    ctx.beginPath();
    ctx.arc(pos.x - 2, pos.y - 2, 2, 0, Math.PI * 2);
    ctx.fill();
    // Reset color
    ctx.fillStyle = '#B87333';
  });
}

/**
 * Add hammered metal texture
 */
function addHammeredTexture(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.2;
  // Hammered texture (small dents and impressions)
  for (let i = 0; i < 80; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 2 + Math.random() * 5;
    ctx.fillStyle = `rgba(${180 + Math.random() * 40}, ${120 + Math.random() * 30}, ${50 + Math.random() * 20}, 0.8)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Add highlight to hammer marks
    ctx.fillStyle = `rgba(255, 230, 150, 0.4)`;
    ctx.beginPath();
    ctx.arc(x - size * 0.3, y - size * 0.3, size * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Add tooling marks
  ctx.strokeStyle = 'rgba(139, 69, 19, 0.3)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 40; i++) {
    const x1 = Math.random() * width;
    const y1 = Math.random() * height;
    const length = 8 + Math.random() * 25;
    const angle = Math.random() * Math.PI;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + Math.cos(angle) * length, y1 + Math.sin(angle) * length);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add June-X signature
 */
function addSignature(ctx, width, height) {
  ctx.save();
  // Position signature at bottom right
  const signatureX = width - 120;
  const signatureY = height - 20;
  // Signature style - small, italic, warm copper color
  ctx.font = 'italic 12px "Arial"';
  ctx.fillStyle = 'rgba(184, 115, 51, 0.7)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  // Add signature
  ctx.fillText(`by ${copperlogoGetBotName()}`, signatureX, signatureY);
  // Add subtle copper-colored underline
  ctx.strokeStyle = 'rgba(184, 115, 51, 0.4)';
  ctx.lineWidth = 0.5;
  const textWidth = ctx.measureText(`by ${copperlogoGetBotName()}`).width;
  ctx.beginPath();
  ctx.moveTo(signatureX - textWidth, signatureY + 2);
  ctx.lineTo(signatureX, signatureY + 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Alternative: Simple copper logo
 */

// Helpers for .crl

const crystallogoGetBotName = getBotName;

const crystallogoGetFooter = getFooter;

const crystallogoAddWatermark = addWatermark;

/**
 * Generate stunning crystal logo with gemstone effects
 */
async function generateCrystalLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create crystal cave background
  createCrystalCave(ctx, width, height);
  // Draw main crystal cluster
  const clusterX = width * 0.75;
  const clusterY = height * 0.6;
  drawCrystalCluster(ctx, clusterX, clusterY);
  // Add crystal light effects
  addCrystalLightBeams(ctx, clusterX, clusterY);
  addCrystalRefractions(ctx, width, height);
  // Create crystal text
  drawCrystalText(ctx, text, width, height);
  // Add floating crystal shards
  addFloatingShards(ctx, width, height);
  addCrystalDust(ctx, width, height);
  // Add gemstone effects
  addGemstoneHighlights(ctx, width, height);
  addRainbowRefractions(ctx, width, height);
  // Add border and signature
  drawCrystalBorder(ctx, width, height);
  addCrystalSignature(ctx, width, height);
  crystallogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create crystal cave background
 */
function createCrystalCave(ctx, width, height) {
  // Deep crystal cave gradient
  const caveGradient = ctx.createLinearGradient(0, 0, 0, height);
  caveGradient.addColorStop(0, '#0a0a2a');
  // Deep blue
  caveGradient.addColorStop(0.3, '#1a1a4a');
  // Royal blue
  caveGradient.addColorStop(0.6, '#2d2d6a');
  // Electric blue
  caveGradient.addColorStop(1, '#0a0a2a');
  // Deep blue

  ctx.fillStyle = caveGradient;
  ctx.fillRect(0, 0, width, height);
  // Add crystal formations in background
  addBackgroundCrystals(ctx, width, height);
  // Add subtle geometric patterns
  addCrystalPatterns(ctx, width, height);
}

/**
 * Add background crystal formations
 */
function addBackgroundCrystals(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  // Large background crystals
  for (let i = 0; i < 8; i++) {
    const x = Math.random() * width;
    const y = height * 0.7 + Math.random() * height * 0.3;
    const size = 20 + Math.random() * 40;
    const hue = 200 + Math.random() * 160;
    drawBackgroundCrystal(ctx, x, y, size, hue);
  }
  ctx.restore();
}

/**
 * Draw individual background crystal
 */
function drawBackgroundCrystal(ctx, x, y, size, hue) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.random() * Math.PI);
  // Crystal body
  const crystalGradient = ctx.createLinearGradient(-size, -size, size, size);
  crystalGradient.addColorStop(0, `hsla(${hue}, 80%, 50%, 0.4)`);
  crystalGradient.addColorStop(0.5, `hsla(${hue}, 100%, 70%, 0.6)`);
  crystalGradient.addColorStop(1, `hsla(${hue}, 80%, 50%, 0.4)`);
  ctx.fillStyle = crystalGradient;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.7, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.7, 0);
  ctx.closePath();
  ctx.fill();
  // Crystal facets
  ctx.strokeStyle = `hsla(${hue}, 100%, 80%, 0.6)`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(0, size);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-size * 0.7, 0);
  ctx.lineTo(size * 0.7, 0);
  ctx.stroke();
  ctx.restore();
}

/**
 * Add geometric crystal patterns
 */
function addCrystalPatterns(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.strokeStyle = 'rgba(100, 150, 255, 0.4)';
  ctx.lineWidth = 1;
  // Hexagonal grid pattern
  const hexSize = 30;
  for (let y = 0; y < height; y += hexSize * 1.5) {
    for (let x = 0; x < width; x += hexSize * 1.732) {
      drawHexagon(ctx, x + (y % (hexSize * 3) ? hexSize * 0.866 : 0), y, hexSize);
    }
  }
  ctx.restore();
}

/**
 * Draw hexagon pattern
 */
function drawHexagon(ctx, x, y, size) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const hexX = x + Math.cos(angle) * size;
    const hexY = y + Math.sin(angle) * size;
    if (i === 0) {
      ctx.moveTo(hexX, hexY);
    } else {
      ctx.lineTo(hexX, hexY);
    }
  }
  ctx.closePath();
  ctx.stroke();
}

/**
 * Draw main crystal cluster
 */
function drawCrystalCluster(ctx, centerX, centerY) {
  ctx.save();
  // Large central crystal
  drawMainCrystal(ctx, centerX, centerY - 30, 50, 220);
  // Surrounding smaller crystals
  const crystalPositions = [
    {
      x: -40,
      y: -10,
      size: 30,
      hue: 200,
      rotation: -0.3,
    },
    {
      x: 35,
      y: -15,
      size: 25,
      hue: 240,
      rotation: 0.2,
    },
    {
      x: -25,
      y: 40,
      size: 20,
      hue: 180,
      rotation: -0.1,
    },
    {
      x: 30,
      y: 35,
      size: 22,
      hue: 260,
      rotation: 0.4,
    },
    {
      x: 0,
      y: 50,
      size: 18,
      hue: 220,
      rotation: 0,
    },
  ];
  crystalPositions.forEach((pos) => {
    drawSingleCrystal(ctx, centerX + pos.x, centerY + pos.y, pos.size, pos.hue, pos.rotation);
  });
  // Crystal cluster base
  const baseGradient = ctx.createRadialGradient(
    centerX,
    centerY + 60,
    0,
    centerX,
    centerY + 60,
    40,
  );
  baseGradient.addColorStop(0, 'rgba(50, 50, 100, 0.8)');
  baseGradient.addColorStop(1, 'rgba(20, 20, 50, 0.4)');
  ctx.fillStyle = baseGradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY + 60, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw main large crystal
 */
function drawMainCrystal(ctx, x, y, size, hue) {
  ctx.save();
  ctx.translate(x, y);
  // Crystal body with multiple facets
  const crystalGradient = ctx.createLinearGradient(-size, -size, size, size);
  crystalGradient.addColorStop(0, `hsla(${hue}, 100%, 40%, 0.9)`);
  crystalGradient.addColorStop(0.3, `hsla(${hue}, 100%, 70%, 0.95)`);
  crystalGradient.addColorStop(0.7, `hsla(${hue}, 100%, 60%, 0.9)`);
  crystalGradient.addColorStop(1, `hsla(${hue}, 100%, 40%, 0.8)`);
  // Main crystal shape (hexagonal)
  ctx.fillStyle = crystalGradient;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.8, -size * 0.3);
  ctx.lineTo(size * 0.8, size * 0.5);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.8, size * 0.5);
  ctx.lineTo(-size * 0.8, -size * 0.3);
  ctx.closePath();
  ctx.fill();
  // Crystal facets with highlights
  addCrystalFacets(ctx, size, hue);
  // Inner crystal glow
  const innerGlow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.6);
  innerGlow.addColorStop(0, `hsla(${hue}, 100%, 80%, 0.6)`);
  innerGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = innerGlow;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Add crystal facets with highlights
 */
function addCrystalFacets(ctx, size, hue) {
  ctx.strokeStyle = `hsla(${hue}, 100%, 90%, 0.8)`;
  ctx.lineWidth = 2;
  // Main facet lines
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(0, size);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-size * 0.8, -size * 0.3);
  ctx.lineTo(size * 0.8, size * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(size * 0.8, -size * 0.3);
  ctx.lineTo(-size * 0.8, size * 0.5);
  ctx.stroke();
  // Facet highlights
  ctx.fillStyle = `hsla(${hue}, 100%, 95%, 0.6)`;
  // Top facet highlight
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.3, -size * 0.6);
  ctx.lineTo(-size * 0.3, -size * 0.6);
  ctx.closePath();
  ctx.fill();
  // Side facet highlights
  ctx.beginPath();
  ctx.moveTo(size * 0.8, -size * 0.3);
  ctx.lineTo(size * 0.5, 0);
  ctx.lineTo(size * 0.8, size * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-size * 0.8, -size * 0.3);
  ctx.lineTo(-size * 0.5, 0);
  ctx.lineTo(-size * 0.8, size * 0.2);
  ctx.closePath();
  ctx.fill();
}

/**
 * Draw single crystal in cluster
 */
function drawSingleCrystal(ctx, x, y, size, hue, rotation) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  const crystalGradient = ctx.createLinearGradient(-size, -size, size, size);
  crystalGradient.addColorStop(0, `hsla(${hue}, 100%, 50%, 0.8)`);
  crystalGradient.addColorStop(0.5, `hsla(${hue}, 100%, 70%, 0.9)`);
  crystalGradient.addColorStop(1, `hsla(${hue}, 100%, 50%, 0.8)`);
  // Crystal shape
  ctx.fillStyle = crystalGradient;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.6, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.6, 0);
  ctx.closePath();
  ctx.fill();
  // Crystal facets
  ctx.strokeStyle = `hsla(${hue}, 100%, 90%, 0.7)`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(0, size);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-size * 0.6, 0);
  ctx.lineTo(size * 0.6, 0);
  ctx.stroke();
  // Crystal highlight
  ctx.fillStyle = `hsla(${hue}, 100%, 95%, 0.5)`;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.2, -size * 0.3);
  ctx.lineTo(-size * 0.2, -size * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Add crystal light beam effects
 */
function addCrystalLightBeams(ctx, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.4;
  // Light beams radiating from crystals
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const length = 100 + Math.random() * 80;
    const hue = 200 + Math.random() * 160;
    const beamGradient = ctx.createLinearGradient(
      centerX,
      centerY,
      centerX + Math.cos(angle) * length,
      centerY + Math.sin(angle) * length,
    );
    beamGradient.addColorStop(0, `hsla(${hue}, 100%, 70%, 0.8)`);
    beamGradient.addColorStop(0.7, `hsla(${hue}, 100%, 50%, 0.4)`);
    beamGradient.addColorStop(1, 'transparent');
    ctx.strokeStyle = beamGradient;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(centerX + Math.cos(angle) * length, centerY + Math.sin(angle) * length);
    ctx.stroke();
  }
  // Crystal aura glow
  const auraGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, 120);
  auraGradient.addColorStop(0, 'rgba(100, 150, 255, 0.6)');
  auraGradient.addColorStop(0.5, 'rgba(80, 120, 255, 0.3)');
  auraGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = auraGradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Add crystal refraction effects
 */
function addCrystalRefractions(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.2;
  // Create refraction patterns (caustics)
  for (let y = 0; y < height; y += 30) {
    for (let x = 0; x < width; x += 30) {
      const intensity = 0.3 + Math.sin(x * 0.02 + y * 0.01) * 0.3;
      const size = 15 + Math.sin(x * 0.03) * 10;
      ctx.fillStyle = `rgba(255, 255, 255, ${intensity})`;
      ctx.beginPath();
      ctx.arc(x + Math.sin(y * 0.02) * 10, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Draw crystal text with gemstone effects
 */
function drawCrystalText(ctx, text, width, height) {
  const centerX = width * 0.35;
  const centerY = height * 0.6;
  ctx.save();
  // Text crystal glow
  ctx.shadowColor = 'rgba(100, 150, 255, 0.8)';
  ctx.shadowBlur = 30;
  // Crystal text gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 100,
    centerY - 50,
    centerX + 100,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#64C8FF');
  // Light blue
  textGradient.addColorStop(0.2, '#9664FF');
  // Purple
  textGradient.addColorStop(0.5, '#FFFFFF');
  // White
  textGradient.addColorStop(0.8, '#64FFC8');
  // Light green
  textGradient.addColorStop(1, '#64C8FF');
  // Light blue

  ctx.font = 'bold 70px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Inner text crystal effect
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Text facet outlines
  ctx.strokeStyle = 'rgba(200, 230, 255, 0.9)';
  ctx.lineWidth = 2;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Add crystal facets to text
  addTextFacets(ctx, text, centerX, centerY);
  ctx.restore();
}

/**
 * Add crystal facets to text
 */
function addTextFacets(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.3;
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 70;
  // Add facet highlights to text
  for (let i = 0; i < text.length * 3; i++) {
    const charPos = i / (text.length * 3);
    const x = centerX - textWidth / 2 + textWidth * charPos;
    const y = centerY - textHeight / 2 + Math.random() * textHeight;
    if (Math.random() > 0.7) {
      const facetSize = 3 + Math.random() * 8;
      const angle = Math.random() * Math.PI * 2;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * facetSize, y + Math.sin(angle) * facetSize);
      ctx.lineTo(
        x + Math.cos(angle + Math.PI / 3) * facetSize,
        y + Math.sin(angle + Math.PI / 3) * facetSize,
      );
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Add floating crystal shards
 */
function addFloatingShards(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.8;
  // Large floating shards
  for (let i = 0; i < 10; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 5 + Math.random() * 15;
    const hue = 200 + Math.random() * 160;
    const rotation = Math.random() * Math.PI;
    drawCrystalShard(ctx, x, y, size, hue, rotation);
  }
  // Small sparkle shards
  for (let i = 0; i < 25; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 2 + Math.random() * 6;
    const hue = 200 + Math.random() * 160;
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.9)`;
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size * 0.6, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size * 0.6, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw individual crystal shard
 */
function drawCrystalShard(ctx, x, y, size, hue, rotation) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  const shardGradient = ctx.createLinearGradient(-size, -size, size, size);
  shardGradient.addColorStop(0, `hsla(${hue}, 100%, 50%, 0.8)`);
  shardGradient.addColorStop(0.5, `hsla(${hue}, 100%, 70%, 0.9)`);
  shardGradient.addColorStop(1, `hsla(${hue}, 100%, 50%, 0.8)`);
  ctx.fillStyle = shardGradient;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.8, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.8, 0);
  ctx.closePath();
  ctx.fill();
  // Shard highlight
  ctx.fillStyle = `hsla(${hue}, 100%, 90%, 0.6)`;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.3, -size * 0.2);
  ctx.lineTo(-size * 0.3, -size * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Add crystal dust particles
 */
function addCrystalDust(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 3;
    const hue = 200 + Math.random() * 160;
    const brightness = 0.6 + Math.random() * 0.4;
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, ${brightness})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Dust glow
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, ${brightness * 0.3})`;
    ctx.beginPath();
    ctx.arc(x, y, size * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add gemstone highlights
 */
function addGemstoneHighlights(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.3;
  // Gemstone sparkles
  for (let i = 0; i < 20; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 2 + Math.random() * 4;
    // Star-shaped sparkle
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    for (let j = 0; j < 5; j++) {
      const angle = (j * Math.PI * 2) / 5;
      const spike = size * 2;
      const indent = size;
      ctx.lineTo(x + Math.cos(angle) * spike, y + Math.sin(angle) * spike);
      ctx.lineTo(
        x + Math.cos(angle + Math.PI / 5) * indent,
        y + Math.sin(angle + Math.PI / 5) * indent,
      );
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add rainbow refraction effects
 */
function addRainbowRefractions(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.1;
  // Rainbow light spots
  for (let i = 0; i < 8; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 30 + Math.random() * 40;
    const hue = Math.random() * 360;
    const refractionGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
    refractionGradient.addColorStop(0, `hsla(${hue}, 100%, 70%, 0.6)`);
    refractionGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = refractionGradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw crystal border
 */
function drawCrystalBorder(ctx, width, height) {
  ctx.save();
  // Crystal border gradient
  const borderGradient = ctx.createLinearGradient(0, 0, width, 0);
  borderGradient.addColorStop(0, '#64C8FF');
  borderGradient.addColorStop(0.3, '#9664FF');
  borderGradient.addColorStop(0.5, '#FFFFFF');
  borderGradient.addColorStop(0.7, '#9664FF');
  borderGradient.addColorStop(1, '#64C8FF');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 10;
  ctx.shadowColor = 'rgba(100, 150, 255, 0.6)';
  ctx.shadowBlur = 20;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner crystal border
  ctx.strokeStyle = 'rgba(200, 230, 255, 0.6)';
  ctx.lineWidth = 3;
  ctx.shadowBlur = 15;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Add crystal corner gems
  addCornerGems(ctx, width, height);
  ctx.restore();
}

/**
 * Add crystal corner gems
 */
function addCornerGems(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.8;
  const corners = [
    {
      x: 30,
      y: 30,
      hue: 200,
    },
    {
      x: width - 30,
      y: 30,
      hue: 240,
    },
    {
      x: 30,
      y: height - 30,
      hue: 180,
    },
    {
      x: width - 30,
      y: height - 30,
      hue: 260,
    },
  ];
  corners.forEach((corner) => {
    // Corner gem
    const gemGradient = ctx.createRadialGradient(corner.x, corner.y, 0, corner.x, corner.y, 8);
    gemGradient.addColorStop(0, `hsla(${corner.hue}, 100%, 80%, 0.9)`);
    gemGradient.addColorStop(1, `hsla(${corner.hue}, 100%, 50%, 0.6)`);
    ctx.fillStyle = gemGradient;
    ctx.beginPath();
    ctx.arc(corner.x, corner.y, 8, 0, Math.PI * 2);
    ctx.fill();
    // Gem highlight
    ctx.fillStyle = `hsla(${corner.hue}, 100%, 95%, 0.8)`;
    ctx.beginPath();
    ctx.arc(corner.x - 2, corner.y - 2, 3, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add crystal-themed signature
 */
function addCrystalSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 110;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.fillStyle = 'rgba(200, 230, 255, 0.9)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(100, 150, 255, 0.6)';
  ctx.shadowBlur = 10;
  ctx.fillText(`by ${crystallogoGetBotName()}`, signatureX, signatureY);
  // Small crystal next to signature
  ctx.fillStyle = '#64C8FF';
  ctx.beginPath();
  ctx.moveTo(signatureX + 5, signatureY - 10);
  ctx.lineTo(signatureX + 10, signatureY - 8);
  ctx.lineTo(signatureX + 5, signatureY - 6);
  ctx.lineTo(signatureX, signatureY - 8);
  ctx.closePath();
  ctx.fill();
  // Crystal highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.beginPath();
  ctx.moveTo(signatureX + 3, signatureY - 9);
  ctx.lineTo(signatureX + 5, signatureY - 8);
  ctx.lineTo(signatureX + 3, signatureY - 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// Helpers for .dml

const darkmagiclogoGetBotName = getBotName;

const darkmagiclogoGetFooter = getFooter;

const darkmagiclogoAddWatermark = addWatermark;

/**
 * Generate sinister dark magic logo with occult effects
 */
async function generateDarkMagicLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create forbidden ritual background
  createForbiddenSanctum(ctx, width, height);
  // Draw dark sorcerer silhouette
  const sorcererX = width * 0.75;
  const sorcererY = height * 0.55;
  drawDarkSorcerer(ctx, sorcererX, sorcererY);
  // Add forbidden ritual circle
  addRitualCircle(ctx, sorcererX, sorcererY);
  // Add dark energy effects
  addDarkEnergy(ctx, sorcererX, sorcererY);
  addShadowTendrils(ctx, width, height);
  // Create cursed text
  drawCursedText(ctx, text, width, height);
  // Add occult symbols and runes
  addOccultSymbols(ctx, width, height);
  addFloatingRunes(ctx, width, height);
  // Add sinister effects
  addBloodDrops(ctx, width, height);
  addSoulParticles(ctx, width, height);
  // Add border and signature
  drawForbiddenBorder(ctx, width, height);
  addDarkSignature(ctx, width, height);
  darkmagiclogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create forbidden sanctum background
 */
function createForbiddenSanctum(ctx, width, height) {
  // Deep abyssal gradient
  const abyssGradient = ctx.createLinearGradient(0, 0, 0, height);
  abyssGradient.addColorStop(0, '#000000');
  // Pure black
  abyssGradient.addColorStop(0.3, '#1a001a');
  // Deep purple black
  abyssGradient.addColorStop(0.6, '#330033');
  // Dark magenta
  abyssGradient.addColorStop(1, '#000000');
  // Pure black

  ctx.fillStyle = abyssGradient;
  ctx.fillRect(0, 0, width, height);
  // Add ancient stone texture
  addAncientStoneTexture(ctx, width, height);
  // Add ritual candles
  addRitualCandles(ctx, width, height);
}

/**
 * Add ancient stone texture
 */
function addAncientStoneTexture(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.1;
  // Stone cracks and patterns
  for (let i = 0; i < 200; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const length = 10 + Math.random() * 30;
    const angle = Math.random() * Math.PI * 2;
    const gray = 30 + Math.random() * 20;
    ctx.strokeStyle = `rgba(${gray}, ${gray}, ${gray}, 0.4)`;
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  // Moss and decay spots
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 3 + Math.random() * 8;
    const green = 30 + Math.random() * 20;
    ctx.fillStyle = `rgba(${green}, ${green}, 20, 0.3)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add ritual candles
 */
function addRitualCandles(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  const candles = [
    {
      x: width * 0.2,
      y: height * 0.7,
    },
    {
      x: width * 0.3,
      y: height * 0.8,
    },
    {
      x: width * 0.8,
      y: height * 0.7,
    },
    {
      x: width * 0.7,
      y: height * 0.8,
    },
  ];
  candles.forEach((candle) => {
    // Candle stick
    ctx.fillStyle = '#2c2c2c';
    ctx.fillRect(candle.x - 4, candle.y - 30, 8, 30);
    // Candle flame
    const flameGradient = ctx.createRadialGradient(
      candle.x,
      candle.y - 35,
      0,
      candle.x,
      candle.y - 35,
      8,
    );
    flameGradient.addColorStop(0, 'rgba(255, 100, 0, 0.9)');
    flameGradient.addColorStop(0.5, 'rgba(255, 50, 0, 0.6)');
    flameGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = flameGradient;
    ctx.beginPath();
    ctx.arc(candle.x, candle.y - 35, 8, 0, Math.PI * 2);
    ctx.fill();
    // Flame flicker
    ctx.fillStyle = 'rgba(255, 200, 0, 0.4)';
    ctx.beginPath();
    ctx.arc(candle.x, candle.y - 38, 4, 0, Math.PI * 2);
    ctx.fill();
    // Candle glow
    const glowGradient = ctx.createRadialGradient(
      candle.x,
      candle.y - 35,
      0,
      candle.x,
      candle.y - 35,
      20,
    );
    glowGradient.addColorStop(0, 'rgba(255, 100, 0, 0.3)');
    glowGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = glowGradient;
    ctx.beginPath();
    ctx.arc(candle.x, candle.y - 35, 20, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw dark sorcerer silhouette
 */
function drawDarkSorcerer(ctx, centerX, centerY) {
  ctx.save();
  // Sorcerer robe silhouette
  const robeGradient = ctx.createLinearGradient(centerX, centerY - 60, centerX, centerY + 40);
  robeGradient.addColorStop(0, 'rgba(20, 0, 40, 0.9)');
  robeGradient.addColorStop(1, 'rgba(0, 0, 0, 0.95)');
  // Robe body
  ctx.fillStyle = robeGradient;
  ctx.beginPath();
  ctx.moveTo(centerX - 25, centerY - 30);
  ctx.bezierCurveTo(
    centerX - 35,
    centerY + 40,
    centerX + 35,
    centerY + 40,
    centerX + 25,
    centerY - 30,
  );
  ctx.fill();
  // Hooded head
  ctx.fillStyle = 'rgba(0, 0, 0, 0.95)';
  ctx.beginPath();
  ctx.arc(centerX, centerY - 45, 20, 0, Math.PI * 2);
  ctx.fill();
  // Hood drape
  ctx.beginPath();
  ctx.moveTo(centerX - 20, centerY - 35);
  ctx.bezierCurveTo(
    centerX - 25,
    centerY - 20,
    centerX + 25,
    centerY - 20,
    centerX + 20,
    centerY - 35,
  );
  ctx.fill();
  // Glowing eyes
  const eyeGradient = ctx.createRadialGradient(
    centerX - 8,
    centerY - 45,
    0,
    centerX - 8,
    centerY - 45,
    6,
  );
  eyeGradient.addColorStop(0, 'rgba(255, 0, 100, 0.9)');
  eyeGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = eyeGradient;
  ctx.beginPath();
  ctx.arc(centerX - 8, centerY - 45, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(centerX + 8, centerY - 45, 6, 0, Math.PI * 2);
  ctx.fill();
  // Eye pupils
  ctx.fillStyle = 'rgba(0, 0, 0, 0.9)';
  ctx.beginPath();
  ctx.arc(centerX - 8, centerY - 45, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(centerX + 8, centerY - 45, 2, 0, Math.PI * 2);
  ctx.fill();
  // Raised hands casting spell
  ctx.fillStyle = 'rgba(20, 0, 40, 0.9)';
  ctx.beginPath();
  ctx.arc(centerX - 35, centerY - 10, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(centerX + 35, centerY - 10, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Add forbidden ritual circle
 */
function addRitualCircle(ctx, centerX, centerY) {
  ctx.save();
  ctx.globalAlpha = 0.8;
  // Outer ritual circle
  ctx.strokeStyle = 'rgba(100, 0, 50, 0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 80, 0, Math.PI * 2);
  ctx.stroke();
  // Inner circle
  ctx.strokeStyle = 'rgba(150, 0, 100, 0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 60, 0, Math.PI * 2);
  ctx.stroke();
  // Pentagram
  drawPentagram(ctx, centerX, centerY, 40);
  // Occult symbols around circle
  addCircleSymbols(ctx, centerX, centerY);
  // Ritual circle glow
  const circleGlow = ctx.createRadialGradient(centerX, centerY, 50, centerX, centerY, 90);
  circleGlow.addColorStop(0, 'rgba(100, 0, 50, 0.4)');
  circleGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = circleGlow;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw pentagram symbol
 */
function drawPentagram(ctx, centerX, centerY, size) {
  ctx.save();
  ctx.strokeStyle = 'rgba(200, 0, 100, 0.9)';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  const points = [];
  for (let i = 0; i < 5; i++) {
    const angle = (i * 2 * Math.PI) / 5 - Math.PI / 2;
    points.push({
      x: centerX + Math.cos(angle) * size,
      y: centerY + Math.sin(angle) * size,
    });
  }
  // Draw pentagram lines
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  ctx.lineTo(points[2].x, points[2].y);
  ctx.lineTo(points[4].x, points[4].y);
  ctx.lineTo(points[1].x, points[1].y);
  ctx.lineTo(points[3].x, points[3].y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

/**
 * Add occult symbols around ritual circle
 */
function addCircleSymbols(ctx, centerX, centerY) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  const symbols = ['†', '‡', 'Ω', 'Ψ', '‡', '∞'];
  const radius = 70;
  symbols.forEach((symbol, index) => {
    const angle = (index / symbols.length) * Math.PI * 2;
    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;
    ctx.fillStyle = 'rgba(150, 0, 100, 0.9)';
    ctx.font = 'bold 14px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, x, y);
  });
  ctx.restore();
}

/**
 * Add dark energy effects
 */
function addDarkEnergy(ctx, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Dark energy pulses
  for (let i = 0; i < 3; i++) {
    const pulseSize = 100 + i * 30;
    const pulseAlpha = 0.2 - i * 0.05;
    ctx.strokeStyle = `rgba(100, 0, 100, ${pulseAlpha})`;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(centerX, centerY, pulseSize, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Energy tendrils from hands
  addEnergyTendrils(ctx, centerX - 35, centerY - 10);
  addEnergyTendrils(ctx, centerX + 35, centerY - 10);
  // Dark aura
  const auraGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, 120);
  auraGradient.addColorStop(0, 'rgba(100, 0, 50, 0.6)');
  auraGradient.addColorStop(0.5, 'rgba(50, 0, 100, 0.3)');
  auraGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = auraGradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Add energy tendrils from hands
 */
function addEnergyTendrils(ctx, handX, handY) {
  ctx.strokeStyle = 'rgba(150, 0, 100, 0.8)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const length = 30 + Math.random() * 40;
    const angle = -0.5 + Math.random();
    ctx.beginPath();
    ctx.moveTo(handX, handY);
    ctx.bezierCurveTo(
      handX + Math.cos(angle) * length * 0.3,
      handY + Math.sin(angle) * length * 0.3,
      handX + Math.cos(angle) * length * 0.7,
      handY + Math.sin(angle) * length * 0.7,
      handX + Math.cos(angle) * length,
      handY + Math.sin(angle) * length,
    );
    ctx.stroke();
    // Tendril glow
    ctx.strokeStyle = 'rgba(200, 0, 150, 0.4)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(handX, handY);
    ctx.bezierCurveTo(
      handX + Math.cos(angle) * length * 0.3,
      handY + Math.sin(angle) * length * 0.3,
      handX + Math.cos(angle) * length * 0.7,
      handY + Math.sin(angle) * length * 0.7,
      handX + Math.cos(angle) * length,
      handY + Math.sin(angle) * length,
    );
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150, 0, 100, 0.8)';
    ctx.lineWidth = 3;
  }
}

/**
 * Add shadow tendrils throughout scene
 */
function addShadowTendrils(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  for (let i = 0; i < 8; i++) {
    const startX = Math.random() * width;
    const startY = height + 20;
    const endX = startX + (Math.random() - 0.5) * 100;
    const endY = Math.random() * height * 0.8;
    ctx.strokeStyle = 'rgba(50, 0, 50, 0.6)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.bezierCurveTo(
      startX + (Math.random() - 0.5) * 50,
      startY - 100,
      endX + (Math.random() - 0.5) * 50,
      endY + 50,
      endX,
      endY,
    );
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw cursed text with dark magic effects
 */
function drawCursedText(ctx, text, width, height) {
  const centerX = width * 0.35;
  const centerY = height * 0.6;
  ctx.save();
  // Text dark glow
  ctx.shadowColor = 'rgba(100, 0, 50, 0.8)';
  ctx.shadowBlur = 30;
  // Cursed text gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 100,
    centerY - 50,
    centerX + 100,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#640064');
  // Deep purple
  textGradient.addColorStop(0.3, '#960096');
  // Magenta
  textGradient.addColorStop(0.7, '#C80064');
  // Crimson
  textGradient.addColorStop(1, '#640064');
  // Deep purple

  ctx.font = 'bold 70px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Inner text corruption
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(200, 0, 100, 0.7)';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Text outline
  ctx.strokeStyle = 'rgba(100, 0, 50, 0.9)';
  ctx.lineWidth = 2;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Add corruption effects to text
  addTextCorruption(ctx, text, centerX, centerY);
  ctx.restore();
}

/**
 * Add corruption effects to text
 */
function addTextCorruption(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.4;
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 70;
  // Add crack-like patterns on text
  for (let i = 0; i < 15; i++) {
    const startX = centerX - textWidth / 2 + Math.random() * textWidth;
    const startY = centerY - textHeight / 2 + Math.random() * textHeight;
    const length = 5 + Math.random() * 15;
    const angle = Math.random() * Math.PI * 2;
    ctx.strokeStyle = 'rgba(50, 0, 0, 0.8)';
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(startX + Math.cos(angle) * length, startY + Math.sin(angle) * length);
    ctx.stroke();
  }
  // Add blood-like drips
  for (let i = 0; i < 8; i++) {
    const dripX = centerX - textWidth / 2 + Math.random() * textWidth;
    const dripY = centerY + textHeight / 2;
    const dripLength = 10 + Math.random() * 20;
    ctx.strokeStyle = 'rgba(150, 0, 0, 0.7)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(dripX, dripY);
    ctx.lineTo(dripX, dripY + dripLength);
    ctx.stroke();
    // Drip bulb
    ctx.fillStyle = 'rgba(150, 0, 0, 0.7)';
    ctx.beginPath();
    ctx.arc(dripX, dripY + dripLength, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add occult symbols floating around
 */
function addOccultSymbols(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  const occultSymbols = ['†', '‡', 'Ω', 'Ψ', '∞', '⌘', '⚡', '☠'];
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 10 + Math.random() * 8;
    const symbol = occultSymbols[Math.floor(Math.random() * occultSymbols.length)];
    ctx.fillStyle = 'rgba(150, 0, 100, 0.8)';
    ctx.font = `bold ${size}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, x, y);
    // Symbol glow
    ctx.fillStyle = 'rgba(100, 0, 50, 0.3)';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add floating forbidden runes
 */
function addFloatingRunes(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.5;
  const runeSymbols = ['ᚠ', 'ᚢ', 'ᚦ', 'ᚨ', 'ᚱ', 'ᚲ', 'ᚷ', 'ᚹ'];
  for (let i = 0; i < 15; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 12 + Math.random() * 10;
    const symbol = runeSymbols[Math.floor(Math.random() * runeSymbols.length)];
    ctx.fillStyle = 'rgba(100, 0, 50, 0.9)';
    ctx.font = `bold ${size}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, x, y);
    // Rune aura
    ctx.strokeStyle = 'rgba(150, 0, 100, 0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.8, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add blood drop effects
 */
function addBloodDrops(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  for (let i = 0; i < 10; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 2 + Math.random() * 4;
    // Blood drop
    const bloodGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
    bloodGradient.addColorStop(0, 'rgba(150, 0, 0, 0.9)');
    bloodGradient.addColorStop(1, 'rgba(100, 0, 0, 0.6)');
    ctx.fillStyle = bloodGradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Blood trail
    const trailLength = 3 + Math.random() * 8;
    ctx.strokeStyle = 'rgba(150, 0, 0, 0.6)';
    ctx.lineWidth = size * 0.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + trailLength);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add soul particles (trapped spirits)
 */
function addSoulParticles(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 25; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 3;
    const hue = 300 + Math.random() * 60;
    // Purple range

    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.8)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Soul particle trail
    const trailLength = 5 + Math.random() * 10;
    const trailAngle = Math.random() * Math.PI * 2;
    ctx.strokeStyle = `hsla(${hue}, 100%, 70%, 0.5)`;
    ctx.lineWidth = size * 0.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(trailAngle) * trailLength, y + Math.sin(trailAngle) * trailLength);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw forbidden border
 */
function drawForbiddenBorder(ctx, width, height) {
  ctx.save();
  // Dark magic border gradient
  const borderGradient = ctx.createLinearGradient(0, 0, width, 0);
  borderGradient.addColorStop(0, '#640064');
  borderGradient.addColorStop(0.3, '#960096');
  borderGradient.addColorStop(0.5, '#C80064');
  borderGradient.addColorStop(0.7, '#960096');
  borderGradient.addColorStop(1, '#640064');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 10;
  ctx.shadowColor = 'rgba(100, 0, 50, 0.6)';
  ctx.shadowBlur = 20;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner forbidden border
  ctx.strokeStyle = 'rgba(150, 0, 100, 0.6)';
  ctx.lineWidth = 3;
  ctx.shadowBlur = 15;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Add occult corner symbols
  addOccultCorners(ctx, width, height);
  ctx.restore();
}

/**
 * Add occult corner symbols
 */
function addOccultCorners(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.8;
  const corners = [
    {
      x: 30,
      y: 30,
    },
    {
      x: width - 30,
      y: 30,
    },
    {
      x: 30,
      y: height - 30,
    },
    {
      x: width - 30,
      y: height - 30,
    },
  ];
  corners.forEach((corner) => {
    // Occult circle
    ctx.strokeStyle = 'rgba(150, 0, 100, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(corner.x, corner.y, 8, 0, Math.PI * 2);
    ctx.stroke();
    // Occult cross
    ctx.beginPath();
    ctx.moveTo(corner.x - 6, corner.y);
    ctx.lineTo(corner.x + 6, corner.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(corner.x, corner.y - 6);
    ctx.lineTo(corner.x, corner.y + 6);
    ctx.stroke();
    // Diagonal lines
    ctx.beginPath();
    ctx.moveTo(corner.x - 4, corner.y - 4);
    ctx.lineTo(corner.x + 4, corner.y + 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(corner.x + 4, corner.y - 4);
    ctx.lineTo(corner.x - 4, corner.y + 4);
    ctx.stroke();
  });
  ctx.restore();
}

/**
 * Add dark signature
 */
function addDarkSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 110;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.fillStyle = 'rgba(150, 0, 100, 0.9)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(100, 0, 50, 0.6)';
  ctx.shadowBlur = 10;
  ctx.fillText(`by ${darkmagiclogoGetBotName()}`, signatureX, signatureY);
  // Small occult symbol next to signature
  ctx.fillStyle = 'rgba(150, 0, 100, 0.8)';
  ctx.font = 'bold 12px Arial';
  ctx.fillText('†', signatureX + 5, signatureY - 8);
  // Symbol glow
  ctx.fillStyle = 'rgba(100, 0, 50, 0.3)';
  ctx.beginPath();
  ctx.arc(signatureX + 5, signatureY - 8, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Helpers for .dl

const diamondlogoGetBotName = getBotName;

const diamondlogoGetFooter = getFooter;

const diamondlogoAddWatermark = addWatermark;

/**
 * Generate brilliant diamond crystal logo
 */
async function generateDiamondLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create deep dark background to make diamonds sparkle
  ctx.fillStyle = '#050514';
  ctx.fillRect(0, 0, width, height);
  // Add starfield background for diamond sparkle contrast
  drawStarfieldBackground(ctx, width, height);
  // Create diamond facets effect
  createDiamondFacets(ctx, text, width, height);
  // Add brilliant diamond reflections
  addDiamondReflections(ctx, text, width, height);
  // Add rainbow light refraction
  addRainbowRefraction(ctx, width, height);
  // Add diamond sparkle particles
  addDiamondSparkles(ctx, width, height);
  // Add luxury border
  drawDiamondBorder(ctx, width, height);
  diamondlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw starfield background for diamond contrast
 */
function drawStarfieldBackground(ctx, width, height) {
  // Add stars
  ctx.fillStyle = '#FFFFFF';
  for (let i = 0; i < 200; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 1.5;
    const alpha = 0.3 + Math.random() * 0.7;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;
  // Add subtle nebula effect
  const nebula = ctx.createRadialGradient(
    width * 0.7,
    height * 0.3,
    0,
    width * 0.7,
    height * 0.3,
    300,
  );
  nebula.addColorStop(0, 'rgba(30, 30, 80, 0.3)');
  nebula.addColorStop(1, 'transparent');
  ctx.fillStyle = nebula;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Create diamond facets effect
 */
function createDiamondFacets(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  // Base diamond shape with multiple facets
  const facetLayers = 8;
  for (let layer = 0; layer < facetLayers; layer++) {
    const offset = layer * 1.5;
    const alpha = 0.1 + (layer / facetLayers) * 0.4;
    // Different facet colors (diamond has slight blue/rainbow tints)
    const hue = 210 + layer * 5;
    // Blueish tones
    const facetColor = `hsla(${hue}, 30%, ${80 - layer * 5}%, ${alpha})`;
    ctx.fillStyle = facetColor;
    ctx.font = 'bold 90px "Arial"';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Offset each layer slightly for facet effect
    ctx.fillText(text.toUpperCase(), centerX + offset, centerY + offset);
  }
  // Main diamond text with crystal clear base
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.font = 'bold 90px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
}

/**
 * Add brilliant diamond reflections
 */
function addDiamondReflections(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  // Primary diamond reflection (bright white)
  const primaryReflection = ctx.createLinearGradient(
    centerX - 250,
    centerY - 60,
    centerX + 250,
    centerY + 40,
  );
  primaryReflection.addColorStop(0, 'rgba(255, 255, 255, 0)');
  primaryReflection.addColorStop(0.3, 'rgba(255, 255, 255, 0.9)');
  primaryReflection.addColorStop(0.5, 'rgba(255, 255, 255, 0.95)');
  primaryReflection.addColorStop(0.7, 'rgba(255, 255, 255, 0.8)');
  primaryReflection.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = primaryReflection;
  ctx.font = 'bold 90px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Secondary reflections (facet highlights)
  ctx.globalCompositeOperation = 'source-over';
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  // Create multiple facet reflection points
  const facetReflections = [
    {
      x: -0.4,
      y: -0.3,
      size: 12,
      brightness: 0.9,
    },
    {
      x: -0.25,
      y: -0.4,
      size: 8,
      brightness: 0.8,
    },
    {
      x: -0.1,
      y: -0.35,
      size: 10,
      brightness: 0.85,
    },
    {
      x: 0.05,
      y: -0.4,
      size: 9,
      brightness: 0.8,
    },
    {
      x: 0.2,
      y: -0.35,
      size: 11,
      brightness: 0.9,
    },
    {
      x: 0.35,
      y: -0.3,
      size: 7,
      brightness: 0.75,
    },
    {
      x: -0.3,
      y: 0.2,
      size: 6,
      brightness: 0.7,
    },
    {
      x: 0.25,
      y: 0.25,
      size: 5,
      brightness: 0.6,
    },
  ];
  facetReflections.forEach((reflection) => {
    const x = centerX + (reflection.x * textWidth) / 2;
    const y = centerY + reflection.y * 50;
    // Diamond reflections are extremely bright and sharp
    ctx.fillStyle = `rgba(255, 255, 255, ${reflection.brightness})`;
    // Create sharp diamond-like reflection shapes
    ctx.beginPath();
    // Diamond shape reflection
    const size = reflection.size;
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size * 0.7, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size * 0.7, y);
    ctx.closePath();
    ctx.fill();
    // Add intense bloom to diamond reflections
    ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
    ctx.shadowBlur = 15;
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add rainbow light refraction (diamond disperses light)
 */
function addRainbowRefraction(ctx, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Rainbow refraction effects around the text
  const rainbowColors = [
    {
      color: 'rgba(255, 0, 0, 0.3)',
      angle: -0.3,
    },
    // Red
    {
      color: 'rgba(255, 165, 0, 0.25)',
      angle: -0.15,
    },
    // Orange
    {
      color: 'rgba(255, 255, 0, 0.2)',
      angle: 0,
    },
    // Yellow
    {
      color: 'rgba(0, 255, 0, 0.25)',
      angle: 0.15,
    },
    // Green
    {
      color: 'rgba(0, 0, 255, 0.3)',
      angle: 0.3,
    },
    // Blue
    {
      color: 'rgba(75, 0, 130, 0.25)',
      angle: 0.45,
    },
    // Indigo
    {
      color: 'rgba(238, 130, 238, 0.2)',
      angle: 0.6,
    },
  ];
  rainbowColors.forEach((color, index) => {
    const angle = color.angle;
    const distance = 60 + index * 8;
    const gradient = ctx.createRadialGradient(
      centerX + Math.cos(angle) * distance,
      centerY + Math.sin(angle) * distance,
      0,
      centerX + Math.cos(angle) * distance,
      centerY + Math.sin(angle) * distance,
      80,
    );
    gradient.addColorStop(0, color.color);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(
      centerX + Math.cos(angle) * distance,
      centerY + Math.sin(angle) * distance,
      80,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add diamond sparkle particles
 */
function addDiamondSparkles(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.9;
  // Diamond sparkles (intense white points)
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 3;
    const brightness = 0.7 + Math.random() * 0.3;
    ctx.fillStyle = `rgba(255, 255, 255, ${brightness})`;
    // Create star-shaped sparkles
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size * 0.3, y - size * 0.3);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x + size * 0.3, y + size * 0.3);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size * 0.3, y + size * 0.3);
    ctx.lineTo(x - size, y);
    ctx.lineTo(x - size * 0.3, y - size * 0.3);
    ctx.closePath();
    ctx.fill();
    // Add intense bloom to sparkles
    ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
    ctx.shadowBlur = 10;
    ctx.fill();
  }
  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.restore();
}

/**
 * Draw luxury diamond border
 */
function drawDiamondBorder(ctx, width, height) {
  // Diamond-studded border
  ctx.strokeStyle = 'rgba(200, 220, 255, 0.6)';
  ctx.lineWidth = 6;
  ctx.shadowColor = 'rgba(100, 150, 255, 0.4)';
  ctx.shadowBlur = 20;
  // Main border
  ctx.strokeRect(15, 15, width - 30, height - 30);
  // Add diamond studs to corners
  const cornerDiamonds = [
    {
      x: 30,
      y: 30,
    },
    {
      x: width - 30,
      y: 30,
    },
    {
      x: 30,
      y: height - 30,
    },
    {
      x: width - 30,
      y: height - 30,
    },
  ];
  cornerDiamonds.forEach((corner) => {
    drawDiamondStud(ctx, corner.x, corner.y, 8);
  });
  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
}

/**
 * Draw individual diamond stud
 */
function drawDiamondStud(ctx, x, y, size) {
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  // Diamond shape
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size, y);
  ctx.closePath();
  ctx.fill();
  // Add reflection to diamond stud
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.beginPath();
  ctx.moveTo(x - size * 0.3, y - size * 0.3);
  ctx.lineTo(x, y - size * 0.1);
  ctx.lineTo(x + size * 0.1, y);
  ctx.lineTo(x - size * 0.1, y + size * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Alternative: Simple diamond logo
 */

// Helpers for .drl

const dragonlogoGetBotName = getBotName;

const dragonlogoGetFooter = getFooter;

const dragonlogoAddWatermark = addWatermark;

/**
 * Generate epic dragon logo with fantasy effects
 */
async function generateDragonLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create mystical background
  createMysticalBackground(ctx, width, height);
  // Draw epic dragon
  const dragonX = width * 0.7;
  const dragonY = height * 0.4;
  drawEpicDragon(ctx, dragonX, dragonY);
  // Add dragon fire breath
  addDragonFire(ctx, dragonX, dragonY);
  // Add scales and dragon details
  addDragonScales(ctx, dragonX, dragonY);
  addDragonWings(ctx, dragonX, dragonY);
  // Create dragon-style text
  drawDragonText(ctx, text, width, height);
  // Add magical effects
  addMagicRunes(ctx, width, height);
  addMysticalParticles(ctx, width, height);
  // Add treasure and fantasy elements
  addTreasurePile(ctx, width, height);
  addFantasyElements(ctx, width, height);
  // Add border and signature
  drawDragonBorder(ctx, width, height);
  addDragonSignature(ctx, width, height);
  dragonlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create mystical fantasy background
 */
function createMysticalBackground(ctx, width, height) {
  // Dark mystical gradient
  const backgroundGradient = ctx.createLinearGradient(0, 0, 0, height);
  backgroundGradient.addColorStop(0, '#1a0a2a');
  // Deep purple
  backgroundGradient.addColorStop(0.3, '#2d1b4e');
  // Royal purple
  backgroundGradient.addColorStop(0.6, '#4a2c7a');
  // Magenta purple
  backgroundGradient.addColorStop(1, '#1a0a2a');
  // Deep purple

  ctx.fillStyle = backgroundGradient;
  ctx.fillRect(0, 0, width, height);
  // Add mystical mist
  addMysticalMist(ctx, width, height);
  // Add ancient ruins in background
  addAncientRuins(ctx, width, height);
}

/**
 * Add mystical mist effects
 */
function addMysticalMist(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  ctx.globalCompositeOperation = 'screen';
  const mistPatches = [
    {
      x: width * 0.2,
      y: height * 0.3,
      size: 120,
      color: [100, 50, 200],
    },
    {
      x: width * 0.7,
      y: height * 0.2,
      size: 100,
      color: [200, 50, 100],
    },
    {
      x: width * 0.4,
      y: height * 0.6,
      size: 110,
      color: [50, 150, 200],
    },
    {
      x: width * 0.8,
      y: height * 0.7,
      size: 90,
      color: [200, 150, 50],
    },
  ];
  mistPatches.forEach((mist) => {
    const [r, g, b] = mist.color;
    const gradient = ctx.createRadialGradient(mist.x, mist.y, 0, mist.x, mist.y, mist.size);
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.6)`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(mist.x, mist.y, mist.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add ancient ruins in background
 */
function addAncientRuins(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.2;
  ctx.strokeStyle = 'rgba(150, 150, 200, 0.4)';
  ctx.lineWidth = 2;
  // Ancient pillars
  for (let i = 0; i < 5; i++) {
    const x = width * 0.1 + i * 80;
    const y = height * 0.6;
    const heightPillar = 80 + Math.random() * 40;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - heightPillar);
    ctx.stroke();
    // Pillar capital
    ctx.beginPath();
    ctx.arc(x, y - heightPillar, 8, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Broken arch
  ctx.beginPath();
  ctx.moveTo(width * 0.6, height * 0.7);
  ctx.quadraticCurveTo(width * 0.7, height * 0.5, width * 0.8, height * 0.7);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw epic dragon character
 */
function drawEpicDragon(ctx, centerX, centerY) {
  ctx.save();
  // Dragon body base
  const bodyGradient = ctx.createLinearGradient(centerX - 50, centerY, centerX + 50, centerY);
  bodyGradient.addColorStop(0, '#8B0000');
  // Dark red
  bodyGradient.addColorStop(0.5, '#B22222');
  // Firebrick
  bodyGradient.addColorStop(1, '#DC143C');
  // Crimson

  // Dragon body (s-shaped curve)
  ctx.strokeStyle = bodyGradient;
  ctx.lineWidth = 15;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(centerX - 80, centerY + 20);
  ctx.bezierCurveTo(
    centerX - 40,
    centerY - 30,
    centerX + 20,
    centerY - 20,
    centerX + 60,
    centerY + 10,
  );
  ctx.stroke();
  // Dragon neck and head
  ctx.beginPath();
  ctx.moveTo(centerX + 60, centerY + 10);
  ctx.bezierCurveTo(
    centerX + 80,
    centerY - 10,
    centerX + 100,
    centerY - 5,
    centerX + 110,
    centerY + 15,
  );
  ctx.stroke();
  // Dragon head
  drawDragonHead(ctx, centerX + 110, centerY + 15);
  // Dragon legs
  drawDragonLegs(ctx, centerX, centerY);
  // Dragon tail
  drawDragonTail(ctx, centerX - 80, centerY + 20);
  ctx.restore();
}

/**
 * Draw detailed dragon head
 */
function drawDragonHead(ctx, headX, headY) {
  // Head shape
  ctx.fillStyle = '#B22222';
  ctx.beginPath();
  ctx.ellipse(headX, headY, 20, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  // Dragon snout
  ctx.fillStyle = '#8B0000';
  ctx.beginPath();
  ctx.ellipse(headX + 15, headY, 10, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Dragon horns
  ctx.strokeStyle = '#FFD700';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  // Left horn
  ctx.beginPath();
  ctx.moveTo(headX - 5, headY - 12);
  ctx.lineTo(headX - 15, headY - 25);
  ctx.stroke();
  // Right horn
  ctx.beginPath();
  ctx.moveTo(headX + 5, headY - 12);
  ctx.lineTo(headX + 15, headY - 25);
  ctx.stroke();
  // Dragon eyes
  ctx.fillStyle = '#FF4500';
  ctx.beginPath();
  ctx.arc(headX - 5, headY - 5, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFF00';
  ctx.beginPath();
  ctx.arc(headX - 5, headY - 5, 2, 0, Math.PI * 2);
  ctx.fill();
  // Nostrils
  ctx.fillStyle = '#8B0000';
  ctx.beginPath();
  ctx.arc(headX + 20, headY - 2, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(headX + 20, headY + 2, 2, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draw dragon legs
 */
function drawDragonLegs(ctx, centerX, centerY) {
  ctx.strokeStyle = '#B22222';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  // Front legs
  ctx.beginPath();
  ctx.moveTo(centerX + 20, centerY + 5);
  ctx.lineTo(centerX + 25, centerY + 30);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(centerX + 40, centerY + 8);
  ctx.lineTo(centerX + 45, centerY + 35);
  ctx.stroke();
  // Back legs
  ctx.beginPath();
  ctx.moveTo(centerX - 40, centerY + 15);
  ctx.lineTo(centerX - 35, centerY + 40);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(centerX - 20, centerY + 18);
  ctx.lineTo(centerX - 15, centerY + 45);
  ctx.stroke();
  // Dragon claws
  ctx.strokeStyle = '#FFD700';
  ctx.lineWidth = 2;
  // Add claws to each leg
  const legPositions = [
    {
      x: centerX + 25,
      y: centerY + 30,
    },
    {
      x: centerX + 45,
      y: centerY + 35,
    },
    {
      x: centerX - 35,
      y: centerY + 40,
    },
    {
      x: centerX - 15,
      y: centerY + 45,
    },
  ];
  legPositions.forEach((leg) => {
    for (let i = 0; i < 3; i++) {
      const angle = -0.5 + i * 0.5;
      const clawLength = 8;
      ctx.beginPath();
      ctx.moveTo(leg.x, leg.y);
      ctx.lineTo(leg.x + Math.cos(angle) * clawLength, leg.y + Math.sin(angle) * clawLength);
      ctx.stroke();
    }
  });
}

/**
 * Draw dragon tail
 */
function drawDragonTail(ctx, tailX, tailY) {
  ctx.strokeStyle = '#B22222';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.bezierCurveTo(tailX - 40, tailY + 20, tailX - 60, tailY - 10, tailX - 80, tailY + 5);
  ctx.stroke();
  // Tail spike
  ctx.strokeStyle = '#FFD700';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(tailX - 80, tailY + 5);
  ctx.lineTo(tailX - 95, tailY - 5);
  ctx.stroke();
}

/**
 * Add dragon wings
 */
function addDragonWings(ctx, centerX, centerY) {
  ctx.save();
  ctx.globalAlpha = 0.8;
  // Left wing
  const wingGradient = ctx.createLinearGradient(
    centerX - 10,
    centerY - 20,
    centerX - 60,
    centerY - 50,
  );
  wingGradient.addColorStop(0, 'rgba(139, 0, 0, 0.9)');
  wingGradient.addColorStop(1, 'rgba(178, 34, 34, 0.6)');
  ctx.fillStyle = wingGradient;
  ctx.beginPath();
  ctx.moveTo(centerX - 10, centerY - 20);
  ctx.lineTo(centerX - 40, centerY - 60);
  ctx.lineTo(centerX - 60, centerY - 30);
  ctx.lineTo(centerX - 30, centerY - 10);
  ctx.closePath();
  ctx.fill();
  // Wing membrane details
  ctx.strokeStyle = 'rgba(160, 40, 40, 0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX - 10, centerY - 20);
  ctx.lineTo(centerX - 35, centerY - 45);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(centerX - 15, centerY - 18);
  ctx.lineTo(centerX - 45, centerY - 35);
  ctx.stroke();
  // Right wing (partially hidden behind body)
  ctx.fillStyle = wingGradient;
  ctx.beginPath();
  ctx.moveTo(centerX + 5, centerY - 15);
  ctx.lineTo(centerX + 25, centerY - 55);
  ctx.lineTo(centerX + 45, centerY - 25);
  ctx.lineTo(centerX + 20, centerY - 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Add dragon scales
 */
function addDragonScales(ctx, centerX, centerY) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  // Scale pattern along body
  const scalePositions = [
    {
      x: centerX - 60,
      y: centerY + 5,
    },
    {
      x: centerX - 40,
      y: centerY - 5,
    },
    {
      x: centerX - 20,
      y: centerY + 8,
    },
    {
      x: centerX,
      y: centerY - 2,
    },
    {
      x: centerX + 20,
      y: centerY + 6,
    },
    {
      x: centerX + 40,
      y: centerY - 3,
    },
  ];
  scalePositions.forEach((scale) => {
    // Individual scale
    ctx.fillStyle = '#FF8C00';
    ctx.beginPath();
    ctx.ellipse(scale.x, scale.y, 6, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Scale highlight
    ctx.fillStyle = '#FFD700';
    ctx.beginPath();
    ctx.ellipse(scale.x - 2, scale.y - 1, 2, 1, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add dragon fire breath
 */
function addDragonFire(ctx, dragonX, dragonY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const fireStartX = dragonX + 120;
  const fireStartY = dragonY + 10;
  // Fire core
  const fireGradient = ctx.createLinearGradient(
    fireStartX,
    fireStartY,
    fireStartX - 100,
    fireStartY,
  );
  fireGradient.addColorStop(0, '#FFFF00');
  // Yellow
  fireGradient.addColorStop(0.3, '#FF4500');
  // Orange red
  fireGradient.addColorStop(0.7, '#DC143C');
  // Crimson
  fireGradient.addColorStop(1, '#8B0000');
  // Dark red

  ctx.strokeStyle = fireGradient;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  // Main fire stream
  ctx.beginPath();
  ctx.moveTo(fireStartX, fireStartY);
  ctx.bezierCurveTo(
    fireStartX - 50,
    fireStartY - 20,
    fireStartX - 80,
    fireStartY + 10,
    fireStartX - 120,
    fireStartY - 5,
  );
  ctx.stroke();
  // Secondary fire streams
  for (let i = 0; i < 3; i++) {
    const variation = (Math.random() - 0.5) * 30;
    ctx.beginPath();
    ctx.moveTo(fireStartX, fireStartY);
    ctx.bezierCurveTo(
      fireStartX - 40,
      fireStartY - 15 + variation,
      fireStartX - 70,
      fireStartY + 5 + variation,
      fireStartX - 100,
      fireStartY - 10 + variation,
    );
    ctx.stroke();
  }
  // Fire glow
  ctx.strokeStyle = 'rgba(255, 200, 0, 0.4)';
  ctx.lineWidth = 25;
  ctx.beginPath();
  ctx.moveTo(fireStartX, fireStartY);
  ctx.bezierCurveTo(
    fireStartX - 50,
    fireStartY - 20,
    fireStartX - 80,
    fireStartY + 10,
    fireStartX - 120,
    fireStartY - 5,
  );
  ctx.stroke();
  // Fire sparks
  addFireSparks(ctx, fireStartX - 60, fireStartY);
  ctx.restore();
}

/**
 * Add fire sparks around dragon fire
 */
function addFireSparks(ctx, fireX, fireY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 15; i++) {
    const sparkX = fireX + (Math.random() - 0.5) * 80;
    const sparkY = fireY + (Math.random() - 0.5) * 40;
    const sparkSize = 1 + Math.random() * 4;
    const sparkLife = 0.3 + Math.random() * 0.7;
    ctx.fillStyle = `rgba(255, 255, 200, ${sparkLife})`;
    ctx.beginPath();
    ctx.arc(sparkX, sparkY, sparkSize, 0, Math.PI * 2);
    ctx.fill();
    // Spark trail
    const trailLength = 5 + Math.random() * 10;
    const trailAngle = Math.random() * Math.PI * 2;
    ctx.strokeStyle = `rgba(255, 200, 100, ${sparkLife * 0.5})`;
    ctx.lineWidth = sparkSize * 0.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sparkX, sparkY);
    ctx.lineTo(
      sparkX + Math.cos(trailAngle) * trailLength,
      sparkY + Math.sin(trailAngle) * trailLength,
    );
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw dragon-style text
 */
function drawDragonText(ctx, text, width, height) {
  const centerX = width * 0.35;
  const centerY = height * 0.6;
  ctx.save();
  // Text shadow for medieval feel
  ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
  ctx.shadowBlur = 15;
  ctx.shadowOffsetX = 5;
  ctx.shadowOffsetY = 5;
  // Dragon scale text gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 100,
    centerY - 50,
    centerX + 100,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#FFD700');
  // Gold
  textGradient.addColorStop(0.3, '#FF8C00');
  // Dark orange
  textGradient.addColorStop(0.7, '#B22222');
  // Firebrick
  textGradient.addColorStop(1, '#8B0000');
  // Dark red

  ctx.font = 'bold 68px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Remove shadow for metallic outline
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  // Metallic edge
  ctx.strokeStyle = 'rgba(255, 215, 0, 0.8)';
  ctx.lineWidth = 3;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Scale-like texture on text
  addTextScaleTexture(ctx, text, centerX, centerY);
  ctx.restore();
}

/**
 * Add scale-like texture to text
 */
function addTextScaleTexture(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.3;
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 68;
  // Add scale pattern overlay
  for (let x = centerX - textWidth / 2; x < centerX + textWidth / 2; x += 12) {
    for (let y = centerY - textHeight / 2; y < centerY + textHeight / 2; y += 10) {
      if (Math.random() > 0.7) {
        ctx.fillStyle = 'rgba(255, 215, 0, 0.4)';
        ctx.beginPath();
        ctx.ellipse(x, y, 4, 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/**
 * Add magical runes around the scene
 */
function addMagicRunes(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.strokeStyle = 'rgba(100, 200, 255, 0.8)';
  ctx.lineWidth = 2;
  const runePositions = [
    {
      x: width * 0.2,
      y: height * 0.3,
    },
    {
      x: width * 0.8,
      y: height * 0.2,
    },
    {
      x: width * 0.3,
      y: height * 0.8,
    },
    {
      x: width * 0.7,
      y: height * 0.7,
    },
  ];
  runePositions.forEach((rune) => {
    // Simple rune circle
    ctx.beginPath();
    ctx.arc(rune.x, rune.y, 15, 0, Math.PI * 2);
    ctx.stroke();
    // Rune symbols
    ctx.beginPath();
    ctx.moveTo(rune.x - 8, rune.y - 8);
    ctx.lineTo(rune.x + 8, rune.y + 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rune.x + 8, rune.y - 8);
    ctx.lineTo(rune.x - 8, rune.y + 8);
    ctx.stroke();
    // Rune glow
    ctx.strokeStyle = 'rgba(150, 220, 255, 0.4)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(rune.x, rune.y, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(100, 200, 255, 0.8)';
    ctx.lineWidth = 2;
  });
  ctx.restore();
}

/**
 * Add mystical particles
 */
function addMysticalParticles(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 4;
    const hue = 200 + Math.random() * 160;
    // Blue to purple range

    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.7)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Particle glow
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.3)`;
    ctx.beginPath();
    ctx.arc(x, y, size * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add treasure pile
 */
function addTreasurePile(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.8;
  const treasureX = width * 0.2;
  const treasureY = height * 0.8;
  // Gold coins
  for (let i = 0; i < 20; i++) {
    const coinX = treasureX + (Math.random() - 0.5) * 60;
    const coinY = treasureY + (Math.random() - 0.5) * 30;
    const coinSize = 3 + Math.random() * 5;
    ctx.fillStyle = '#FFD700';
    ctx.beginPath();
    ctx.arc(coinX, coinY, coinSize, 0, Math.PI * 2);
    ctx.fill();
    // Coin highlight
    ctx.fillStyle = '#FFFF00';
    ctx.beginPath();
    ctx.arc(coinX - coinSize * 0.3, coinY - coinSize * 0.3, coinSize * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Gems
  const gemColors = ['#FF0000', '#00FF00', '#0000FF', '#FF00FF'];
  for (let i = 0; i < 5; i++) {
    const gemX = treasureX + (Math.random() - 0.5) * 50;
    const gemY = treasureY + (Math.random() - 0.5) * 20;
    const gemSize = 4 + Math.random() * 3;
    const gemColor = gemColors[Math.floor(Math.random() * gemColors.length)];
    ctx.fillStyle = gemColor;
    ctx.beginPath();
    ctx.moveTo(gemX, gemY - gemSize);
    ctx.lineTo(gemX + gemSize, gemY);
    ctx.lineTo(gemX, gemY + gemSize);
    ctx.lineTo(gemX - gemSize, gemY);
    ctx.closePath();
    ctx.fill();
    // Gem highlight
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(gemX - gemSize * 0.3, gemY - gemSize * 0.3);
    ctx.lineTo(gemX, gemY - gemSize * 0.1);
    ctx.lineTo(gemX - gemSize * 0.1, gemY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add fantasy elements (mountains, etc.)
 */
function addFantasyElements(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.4;
  ctx.strokeStyle = 'rgba(100, 100, 150, 0.6)';
  ctx.lineWidth = 3;
  // Distant mountains
  for (let i = 0; i < 5; i++) {
    const mountainX = i * 60;
    const mountainHeight = 30 + Math.random() * 20;
    ctx.beginPath();
    ctx.moveTo(mountainX, height * 0.7);
    ctx.lineTo(mountainX + 30, height * 0.7 - mountainHeight);
    ctx.lineTo(mountainX + 60, height * 0.7);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw dragon-themed border
 */
function drawDragonBorder(ctx, width, height) {
  ctx.save();
  // Dragon scale border gradient
  const borderGradient = ctx.createLinearGradient(0, 0, width, 0);
  borderGradient.addColorStop(0, '#8B0000');
  borderGradient.addColorStop(0.3, '#B22222');
  borderGradient.addColorStop(0.5, '#FF8C00');
  borderGradient.addColorStop(0.7, '#B22222');
  borderGradient.addColorStop(1, '#8B0000');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 10;
  ctx.shadowColor = 'rgba(255, 100, 0, 0.6)';
  ctx.shadowBlur = 20;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner metallic border
  ctx.strokeStyle = 'rgba(255, 215, 0, 0.6)';
  ctx.lineWidth = 3;
  ctx.shadowBlur = 15;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Add dragon claw marks at corners
  addDragonClawMarks(ctx, width, height);
  ctx.restore();
}

/**
 * Add dragon claw marks at corners
 */
function addDragonClawMarks(ctx, width, height) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 215, 0, 0.8)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  const corners = [
    {
      x: 25,
      y: 25,
    },
    {
      x: width - 25,
      y: 25,
    },
    {
      x: 25,
      y: height - 25,
    },
    {
      x: width - 25,
      y: height - 25,
    },
  ];
  corners.forEach((corner) => {
    // Three claw marks
    for (let i = 0; i < 3; i++) {
      const angle = -0.3 + i * 0.3;
      const length = 15;
      ctx.beginPath();
      ctx.moveTo(corner.x, corner.y);
      ctx.lineTo(corner.x + Math.cos(angle) * length, corner.y + Math.sin(angle) * length);
      ctx.stroke();
    }
  });
  ctx.restore();
}

/**
 * Add dragon-themed signature
 */
function addDragonSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 110;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.fillStyle = 'rgba(255, 215, 0, 0.9)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(255, 100, 0, 0.6)';
  ctx.shadowBlur = 10;
  ctx.fillText(`by ${dragonlogoGetBotName()}`, signatureX, signatureY);
  // Small dragon scale next to signature
  ctx.fillStyle = '#FF8C00';
  ctx.beginPath();
  ctx.ellipse(signatureX + 5, signatureY - 8, 6, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  // Scale highlight
  ctx.fillStyle = '#FFD700';
  ctx.beginPath();
  ctx.ellipse(signatureX + 3, signatureY - 9, 2, 1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Helpers for .fl

const firelogoGetBotName = getBotName;

const firelogoAddWatermark = addWatermark;

/**
 * Generate a realistic fire logo
 */
async function generateFireLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Background gradient
  const bgGradient = ctx.createLinearGradient(0, 0, 0, height);
  bgGradient.addColorStop(0, '#0a0a0a');
  // Dark top
  bgGradient.addColorStop(0.4, '#8B0000');
  // Dark red
  bgGradient.addColorStop(0.7, '#FF4500');
  // Orange red
  bgGradient.addColorStop(0.9, '#FF8C00');
  // Orange
  bgGradient.addColorStop(1, '#0a0a0a');
  // Dark bottom
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, width, height);
  // Fire-like noise
  addFireBackgroundNoise(ctx, width, height);
  // Text
  ctx.font = 'bold 80px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Fire gradient for text
  const textGradient = ctx.createLinearGradient(0, height / 2 - 50, 0, height / 2 + 50);
  textGradient.addColorStop(0, '#FFFF00');
  // Yellow
  textGradient.addColorStop(0.3, '#FFA500');
  // Orange
  textGradient.addColorStop(0.7, '#FF4500');
  // OrangeRed
  textGradient.addColorStop(1, '#8B0000');
  // DarkRed
  ctx.fillStyle = textGradient;
  // Glow shadow
  ctx.shadowColor = '#FF4500';
  ctx.shadowBlur = 25;
  ctx.fillText(text.toUpperCase(), width / 2, height / 2);
  // Inner stroke glow
  ctx.shadowColor = '#FFFF00';
  ctx.shadowBlur = 15;
  ctx.lineWidth = 2;
  ctx.strokeStyle = textGradient;
  ctx.strokeText(text.toUpperCase(), width / 2, height / 2);
  // Add fire particles
  addFireParticles(ctx, width, height);
  // Fire border
  ctx.strokeStyle = '#FF8C00';
  ctx.lineWidth = 5;
  ctx.shadowColor = '#FF4500';
  ctx.shadowBlur = 20;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  firelogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Adds fire-like noise background
 */
function addFireBackgroundNoise(ctx, width, height) {
  ctx.globalAlpha = 0.25;
  for (let i = 0; i < 1200; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 3 + 1;
    const rand = Math.random();
    if (rand > 0.7) ctx.fillStyle = '#FFFF00';
    else if (rand > 0.4) ctx.fillStyle = '#FFA500';
    else ctx.fillStyle = '#FF4500';
    ctx.fillRect(x, y, size, size);
  }
  ctx.globalAlpha = 1.0;
}

/**
 * Adds fire particles around the text
 */
function addFireParticles(ctx, width, height) {
  ctx.globalAlpha = 0.7;
  for (let i = 0; i < 250; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.random() * 120 + 50;
    const x = width / 2 + Math.cos(angle) * distance;
    const y = height / 2 + Math.sin(angle) * distance;
    const size = Math.random() * 4 + 1;
    const rand = Math.random();
    if (rand > 0.8) ctx.fillStyle = '#FFFF00';
    else if (rand > 0.5) ctx.fillStyle = '#FFA500';
    else ctx.fillStyle = '#FF4500';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;
}

// Helpers for .gl

const glowlogoGetBotName = getBotName;

const glowlogoGetFooter = getFooter;

const glowlogoAddWatermark = addWatermark;

/**
 * Generate intense glowing logo with vibrant light effects
 */
async function generateGlowLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create deep dark background for maximum glow contrast
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  // Add cosmic background effects
  drawCosmicBackground(ctx, width, height);
  // Create vibrant rainbow glow gradient
  const glowGradient = ctx.createLinearGradient(0, 70, 0, 330);
  glowGradient.addColorStop(0, '#FF0080');
  // Magenta
  glowGradient.addColorStop(0.2, '#FF00FF');
  // Pink
  glowGradient.addColorStop(0.4, '#8000FF');
  // Purple
  glowGradient.addColorStop(0.6, '#0080FF');
  // Blue
  glowGradient.addColorStop(0.8, '#00FF80');
  // Green
  glowGradient.addColorStop(1, '#FFFF00');
  // Yellow

  // Main text with intense glow effect
  ctx.font = 'bold 88px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Create multi-layer glow effect
  createMultiLayerGlow(ctx, text, width, height, glowGradient);
  // Add radiant light bursts
  addLightBursts(ctx, width, height);
  // Add floating glow particles
  addGlowParticles(ctx, width, height);
  // Add rainbow aura effect
  addRainbowAura(ctx, text, width, height);
  // Add holographic border
  drawHolographicBorder(ctx, width, height);
  // Add June-X signature
  glowlogoAddSignature(ctx, width, height);
  glowlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw cosmic background for glow effect
 */
function drawCosmicBackground(ctx, width, height) {
  // Create deep space gradient
  const spaceGradient = ctx.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 1.2,
  );
  spaceGradient.addColorStop(0, '#000033');
  spaceGradient.addColorStop(0.3, '#000022');
  spaceGradient.addColorStop(0.7, '#000011');
  spaceGradient.addColorStop(1, '#000000');
  ctx.fillStyle = spaceGradient;
  ctx.fillRect(0, 0, width, height);
  // Add distant stars
  ctx.fillStyle = '#FFFFFF';
  for (let i = 0; i < 150; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 2;
    const alpha = 0.3 + Math.random() * 0.7;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;
  // Add nebula clouds
  addNebulaEffects(ctx, width, height);
}

/**
 * Add nebula cloud effects
 */
function addNebulaEffects(ctx, width, height) {
  const nebulas = [
    {
      x: width * 0.2,
      y: height * 0.3,
      size: 150,
      color: 'rgba(255, 0, 128, 0.1)',
    },
    {
      x: width * 0.7,
      y: height * 0.2,
      size: 120,
      color: 'rgba(128, 0, 255, 0.08)',
    },
    {
      x: width * 0.3,
      y: height * 0.7,
      size: 130,
      color: 'rgba(0, 128, 255, 0.09)',
    },
    {
      x: width * 0.8,
      y: height * 0.6,
      size: 110,
      color: 'rgba(0, 255, 128, 0.07)',
    },
  ];
  nebulas.forEach((nebula) => {
    const gradient = ctx.createRadialGradient(
      nebula.x,
      nebula.y,
      0,
      nebula.x,
      nebula.y,
      nebula.size,
    );
    gradient.addColorStop(0, nebula.color);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(nebula.x, nebula.y, nebula.size, 0, Math.PI * 2);
    ctx.fill();
  });
}

/**
 * Create multi-layer glow effect
 */
function createMultiLayerGlow(ctx, text, width, height, glowGradient) {
  const centerX = width / 2;
  const centerY = height / 2;
  // Multiple glow layers with different colors and intensities
  const glowLayers = [
    {
      blur: 60,
      alpha: 0.3,
      color: '#FF0080',
      offset: 0,
    },
    {
      blur: 50,
      alpha: 0.4,
      color: '#FF00FF',
      offset: 1,
    },
    {
      blur: 40,
      alpha: 0.5,
      color: '#8000FF',
      offset: 2,
    },
    {
      blur: 30,
      alpha: 0.6,
      color: '#0080FF',
      offset: 1,
    },
    {
      blur: 20,
      alpha: 0.7,
      color: '#00FF80',
      offset: 0,
    },
    {
      blur: 10,
      alpha: 0.8,
      color: '#FFFF00',
      offset: -1,
    },
  ];
  // Apply glow layers
  for (const layer of glowLayers) {
    ctx.shadowColor = layer.color;
    ctx.shadowBlur = layer.blur;
    ctx.fillStyle = `rgba(255, 255, 255, ${layer.alpha})`;
    ctx.fillText(text.toUpperCase(), centerX + layer.offset, centerY + layer.offset);
  }
  // Main glowing text
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.fillStyle = glowGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Inner white core for extra brightness
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  ctx.restore();
  // Edge highlights
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 2;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
}

/**
 * Add radiant light bursts
 */
function addLightBursts(ctx, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  ctx.globalAlpha = 0.4;
  // Multiple light burst layers
  for (let burst = 0; burst < 3; burst++) {
    const burstSize = 200 + burst * 100;
    const burstAlpha = 0.3 - burst * 0.1;
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const length = burstSize;
      const gradient = ctx.createLinearGradient(
        centerX,
        centerY,
        centerX + Math.cos(angle) * length,
        centerY + Math.sin(angle) * length,
      );
      // Rainbow burst colors
      const hue = (i * 15) % 360;
      gradient.addColorStop(0, `hsla(${hue}, 100%, 70%, ${burstAlpha})`);
      gradient.addColorStop(0.7, `hsla(${hue}, 100%, 50%, ${burstAlpha * 0.5})`);
      gradient.addColorStop(1, 'transparent');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 8 - burst * 2;
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(centerX + Math.cos(angle) * length, centerY + Math.sin(angle) * length);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Add floating glow particles
 */
function addGlowParticles(ctx, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  ctx.globalAlpha = 0.8;
  // Large glow orbs
  for (let i = 0; i < 25; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 80 + Math.random() * 250;
    const size = 3 + Math.random() * 8;
    const hue = Math.random() * 360;
    const x = centerX + Math.cos(angle) * distance;
    const y = centerY + Math.sin(angle) * distance;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, size * 3);
    gradient.addColorStop(0, `hsla(${hue}, 100%, 80%, 0.9)`);
    gradient.addColorStop(0.7, `hsla(${hue}, 100%, 60%, 0.6)`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, size * 3, 0, Math.PI * 2);
    ctx.fill();
    // Bright core
    ctx.fillStyle = `hsla(${hue}, 100%, 90%, 0.8)`;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Small sparkles
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 3;
    const hue = Math.random() * 360;
    const brightness = 0.7 + Math.random() * 0.3;
    ctx.fillStyle = `hsla(${hue}, 100%, 80%, ${brightness})`;
    // Star shape
    ctx.beginPath();
    for (let j = 0; j < 5; j++) {
      const angle = (j * Math.PI * 2) / 5;
      const spike = size;
      const indent = size * 0.4;
      ctx.lineTo(x + Math.cos(angle) * spike, y + Math.sin(angle) * spike);
      ctx.lineTo(
        x + Math.cos(angle + Math.PI / 5) * indent,
        y + Math.sin(angle + Math.PI / 5) * indent,
      );
    }
    ctx.closePath();
    ctx.fill();
    // Add intense bloom
    ctx.shadowColor = `hsla(${hue}, 100%, 70%, 0.8)`;
    ctx.shadowBlur = 12;
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add rainbow aura effect around text
 */
function addRainbowAura(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Rainbow aura rings
  for (let ring = 0; ring < 3; ring++) {
    const ringSize = 120 + ring * 40;
    const ringAlpha = 0.2 - ring * 0.05;
    for (let i = 0; i < 36; i++) {
      const angle = (i / 36) * Math.PI * 2;
      const hue = (i * 10) % 360;
      const x = centerX + Math.cos(angle) * ringSize;
      const y = centerY + Math.sin(angle) * ringSize;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, 30);
      gradient.addColorStop(0, `hsla(${hue}, 100%, 70%, ${ringAlpha})`);
      gradient.addColorStop(1, 'transparent');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, 30, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Draw holographic border
 */
function drawHolographicBorder(ctx, width, height) {
  // Outer rainbow border
  const outerBorder = ctx.createLinearGradient(0, 0, width, height);
  outerBorder.addColorStop(0, '#FF0080');
  outerBorder.addColorStop(0.2, '#FF00FF');
  outerBorder.addColorStop(0.4, '#8000FF');
  outerBorder.addColorStop(0.6, '#0080FF');
  outerBorder.addColorStop(0.8, '#00FF80');
  outerBorder.addColorStop(1, '#FFFF00');
  ctx.strokeStyle = outerBorder;
  ctx.lineWidth = 10;
  ctx.shadowColor = '#FFFFFF';
  ctx.shadowBlur = 30;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Middle glow border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = 4;
  ctx.shadowBlur = 20;
  ctx.strokeRect(18, 18, width - 36, height - 36);
  // Inner holographic line
  const innerBorder = ctx.createLinearGradient(width, 0, 0, height);
  innerBorder.addColorStop(0, '#FFFF00');
  innerBorder.addColorStop(0.2, '#00FF80');
  innerBorder.addColorStop(0.4, '#0080FF');
  innerBorder.addColorStop(0.6, '#8000FF');
  innerBorder.addColorStop(0.8, '#FF00FF');
  innerBorder.addColorStop(1, '#FF0080');
  ctx.strokeStyle = innerBorder;
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(26, 26, width - 52, height - 52);
  // Add corner glow accents
  addCornerGlowAccents(ctx, width, height);
}

/**
 * Add corner glow accents
 */
function addCornerGlowAccents(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  const corners = [
    {
      x: 25,
      y: 25,
    },
    {
      x: width - 25,
      y: 25,
    },
    {
      x: 25,
      y: height - 25,
    },
    {
      x: width - 25,
      y: height - 25,
    },
  ];
  corners.forEach((corner, index) => {
    const hue = (index * 90) % 360;
    const gradient = ctx.createRadialGradient(corner.x, corner.y, 0, corner.x, corner.y, 25);
    gradient.addColorStop(0, `hsla(${hue}, 100%, 70%, 0.9)`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(corner.x, corner.y, 25, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add June-X signature
 */
function glowlogoAddSignature(ctx, width, height) {
  ctx.save();
  // Position signature at bottom right
  const signatureX = width - 120;
  const signatureY = height - 20;
  // Signature style - small, italic, glowing
  ctx.font = 'italic 12px "Arial"';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  // Add rainbow glow to signature
  ctx.shadowColor = '#FF00FF';
  ctx.shadowBlur = 8;
  // Add signature
  ctx.fillText(`by ${glowlogoGetBotName()}`, signatureX, signatureY);
  // Add subtle rainbow underline
  const underlineGradient = ctx.createLinearGradient(
    signatureX - ctx.measureText(`by ${glowlogoGetBotName()}`).width,
    signatureY + 2,
    signatureX,
    signatureY + 2,
  );
  underlineGradient.addColorStop(0, '#FF0080');
  underlineGradient.addColorStop(0.5, '#0080FF');
  underlineGradient.addColorStop(1, '#FFFF00');
  ctx.strokeStyle = underlineGradient;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(signatureX - ctx.measureText(`by ${glowlogoGetBotName()}`).width, signatureY + 2);
  ctx.lineTo(signatureX, signatureY + 2);
  ctx.stroke();
  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.restore();
}

// Helpers for .gol

const goldlogoGetBotName = getBotName;

const goldlogoGetFooter = getFooter;

const goldlogoAddWatermark = addWatermark;

/**
 * Generate luxurious gold logo using canvas
 */
async function generateGoldLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create luxurious dark background
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, 0, width, height);
  // Add elegant background pattern
  drawLuxuryBackground(ctx, width, height);
  // Create gold gradient for text
  const goldGradient = ctx.createLinearGradient(0, 100, 0, 300);
  goldGradient.addColorStop(0, '#FFD700');
  // Gold
  goldGradient.addColorStop(0.3, '#FFEC8B');
  // Light Goldenrod
  goldGradient.addColorStop(0.5, '#DAA520');
  // Goldenrod
  goldGradient.addColorStop(0.7, '#B8860B');
  // Dark Goldenrod
  goldGradient.addColorStop(1, '#8B7500');
  // Dark Gold

  // Main text with gold effect
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Text shadow for 3D effect
  ctx.shadowColor = '#000000';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 3;
  // Draw text with gold gradient
  ctx.fillStyle = goldGradient;
  ctx.fillText(text.toUpperCase(), width / 2, height / 2);
  // Add inner highlight for metallic effect
  ctx.shadowColor = 'transparent';
  const highlightGradient = ctx.createLinearGradient(0, 150, 0, 200);
  highlightGradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
  highlightGradient.addColorStop(1, 'rgba(255, 255, 255, 0.2)');
  ctx.fillStyle = highlightGradient;
  ctx.globalCompositeOperation = 'screen';
  ctx.fillText(text.toUpperCase(), width / 2, height / 2 - 2);
  ctx.globalCompositeOperation = 'source-over';
  // Add gold border with embossed effect
  drawGoldBorder(ctx, width, height);
  // Add luxury elements
  addLuxuryElements(ctx, width, height);
  goldlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw luxury background pattern
 */
function drawLuxuryBackground(ctx, width, height) {
  // Create subtle radial gradient
  const radialGradient = ctx.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    width / 2,
  );
  radialGradient.addColorStop(0, '#2a2a2a');
  radialGradient.addColorStop(1, '#1a1a1a');
  ctx.fillStyle = radialGradient;
  ctx.fillRect(0, 0, width, height);
  // Add subtle pattern
  ctx.strokeStyle = 'rgba(255, 215, 0, 0.1)';
  ctx.lineWidth = 1;
  // Diagonal lines pattern
  for (let i = -width; i < width * 2; i += 20) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + height, height);
    ctx.stroke();
  }
  // Add corner decorations
  drawCornerDecorations(ctx, width, height);
}

/**
 * Draw decorative gold border
 */
function drawGoldBorder(ctx, width, height) {
  const borderGradient = ctx.createLinearGradient(0, 0, width, height);
  borderGradient.addColorStop(0, '#FFD700');
  borderGradient.addColorStop(0.5, '#DAA520');
  borderGradient.addColorStop(1, '#FFD700');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 8;
  ctx.shadowColor = '#FFD700';
  ctx.shadowBlur = 15;
  // Main border
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Inner border
  ctx.strokeStyle = 'rgba(255, 215, 0, 0.3)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(30, 30, width - 60, height - 60);
}

/**
 * Add luxury decorative elements
 */
function addLuxuryElements(ctx, width, height) {
  // Add sparkle effects
  ctx.fillStyle = '#FFD700';
  ctx.shadowColor = '#FFD700';
  ctx.shadowBlur = 10;
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 3 + 1;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

/**
 * Draw corner decorations
 */
function drawCornerDecorations(ctx, width, height) {
  ctx.strokeStyle = 'rgba(255, 215, 0, 0.3)';
  ctx.lineWidth = 2;
  const cornerSize = 30;
  // Top-left corner
  ctx.beginPath();
  ctx.moveTo(20, 20 + cornerSize);
  ctx.lineTo(20, 20);
  ctx.lineTo(20 + cornerSize, 20);
  ctx.stroke();
  // Top-right corner
  ctx.beginPath();
  ctx.moveTo(width - 20 - cornerSize, 20);
  ctx.lineTo(width - 20, 20);
  ctx.lineTo(width - 20, 20 + cornerSize);
  ctx.stroke();
  // Bottom-left corner
  ctx.beginPath();
  ctx.moveTo(20, height - 20 - cornerSize);
  ctx.lineTo(20, height - 20);
  ctx.lineTo(20 + cornerSize, height - 20);
  ctx.stroke();
  // Bottom-right corner
  ctx.beginPath();
  ctx.moveTo(width - 20 - cornerSize, height - 20);
  ctx.lineTo(width - 20, height - 20);
  ctx.lineTo(width - 20, height - 20 - cornerSize);
  ctx.stroke();
}

/**
 * Alternative simple gold logo
 */

// Helpers for .grl

const gradientlogoGetBotName = getBotName;

const gradientlogoGetFooter = getFooter;

const gradientlogoAddWatermark = addWatermark;

/**
 * Generate beautiful gradient logo using canvas
 */
async function generateGradientLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Generate random gradient colors
  const gradientColors = getRandomGradientColors();
  // Create background gradient
  const bgGradient = ctx.createLinearGradient(0, 0, width, height);
  bgGradient.addColorStop(0, gradientColors[0]);
  bgGradient.addColorStop(0.5, gradientColors[1]);
  bgGradient.addColorStop(1, gradientColors[2]);
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, width, height);
  // Add subtle pattern overlay
  addPatternOverlay(ctx, width, height);
  // Create text gradient (complementary to background)
  const textGradient = ctx.createLinearGradient(0, 150, 0, 250);
  textGradient.addColorStop(0, getContrastColor(gradientColors[0]));
  textGradient.addColorStop(0.5, getContrastColor(gradientColors[1]));
  textGradient.addColorStop(1, getContrastColor(gradientColors[2]));
  // Main text with gradient effect
  ctx.font = 'bold 80px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Text shadow for depth
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 15;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 3;
  // Draw gradient text
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), width / 2, height / 2);
  // Add text outline for better readability
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 2;
  ctx.strokeText(text.toUpperCase(), width / 2, height / 2);
  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  // Add modern border
  drawModernBorder(ctx, width, height, gradientColors);
  // Add floating particles
  addFloatingParticles(ctx, width, height, gradientColors);
  gradientlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Get random gradient color combinations
 */
function getRandomGradientColors() {
  const gradients = [
    ['#667eea', '#764ba2', '#f093fb'],
    // Purple to Pink
    ['#4facfe', '#00f2fe', '#43e97b'],
    // Blue to Green
    ['#fa709a', '#fee140', '#ff6b6b'],
    // Pink to Yellow to Red
    ['#a8edea', '#fed6e3', '#a8edea'],
    // Pastel Blue to Pink
    ['#ff9a9e', '#fecfef', '#fecfef'],
    // Coral to Pink
    ['#a1c4fd', '#c2e9fb', '#a1c4fd'],
    // Light Blue
    ['#d4fc79', '#96e6a1', '#d4fc79'],
    // Green to Light Green
    ['#fad0c4', '#ffd1ff', '#fad0c4'],
    // Peach to Pink
    ['#ffecd2', '#fcb69f', '#ffecd2'],
    // Orange to Peach
    ['#a3bded', '#6991c7', '#a3bded'],
    // Blue to Dark Blue
    ['#ff9a8b', '#ff6a88', '#ff99ac'],
    // Red to Pink
    ['#cd9cf2', '#f6f3ff', '#cd9cf2'],
    // Purple to White
    ['#6a11cb', '#2575fc', '#6a11cb'],
    // Deep Purple to Blue
    ['#ff8177', '#ff867a', '#ff8c7f'],
    // Coral Gradient
    ['#74ebd5', '#9face6', '#74ebd5'],
  ];
  return gradients[Math.floor(Math.random() * gradients.length)];
}

/**
 * Get contrasting text color for readability
 */
function getContrastColor(hexColor) {
  // Convert hex to RGB
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  // Calculate luminance
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  // Return white for dark backgrounds, black for light backgrounds
  return luminance > 0.5 ? '#000000' : '#FFFFFF';
}

/**
 * Add subtle pattern overlay
 */
function addPatternOverlay(ctx, width, height) {
  ctx.globalAlpha = 0.1;
  // Create geometric pattern
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1;
  // Diagonal lines
  for (let i = -width; i < width * 2; i += 25) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + height, height);
    ctx.stroke();
  }
  // Reverse diagonal lines
  for (let i = -width; i < width * 2; i += 25) {
    ctx.beginPath();
    ctx.moveTo(i, height);
    ctx.lineTo(i + height, 0);
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;
}

/**
 * Draw modern border with gradient
 */
function drawModernBorder(ctx, width, height, colors) {
  const borderGradient = ctx.createLinearGradient(0, 0, width, height);
  borderGradient.addColorStop(0, colors[0]);
  borderGradient.addColorStop(0.5, colors[1]);
  borderGradient.addColorStop(1, colors[2]);
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 6;
  ctx.shadowColor = colors[1];
  ctx.shadowBlur = 10;
  // Main border
  ctx.strokeRect(15, 15, width - 30, height - 30);
  // Inner subtle border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(25, 25, width - 50, height - 50);
}

/**
 * Add floating particles for dynamic effect
 */
function addFloatingParticles(ctx, width, height, colors) {
  ctx.globalAlpha = 0.6;
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 4 + 1;
    const colorIndex = Math.floor(Math.random() * colors.length);
    ctx.fillStyle = colors[colorIndex];
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;
}

/**
 * Alternative: Custom gradient with specific colors
 */

// Helpers for .igl

const iceglowlogoGetBotName = getBotName;

const iceglowlogoGetFooter = getFooter;

const iceglowlogoAddWatermark = addWatermark;

/**
 * Generate glowing ice logo with light effects
 */
async function generateIceGlowLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create deep night background for glow contrast
  ctx.fillStyle = '#050a14';
  ctx.fillRect(0, 0, width, height);
  // Add glowing background effects
  drawGlowingBackground(ctx, width, height);
  // Create glowing ice gradient
  const glowGradient = ctx.createLinearGradient(0, 80, 0, 320);
  glowGradient.addColorStop(0, '#FFFFFF');
  // Bright center
  glowGradient.addColorStop(0.2, '#B8F8FF');
  // Electric blue
  glowGradient.addColorStop(0.4, '#80F0FF');
  // Bright cyan
  glowGradient.addColorStop(0.6, '#48E8FF');
  // Medium cyan
  glowGradient.addColorStop(0.8, '#20E0FF');
  // Deep cyan
  glowGradient.addColorStop(1, '#00D8FF');
  // Glowing base

  // Main text with glowing ice effect
  ctx.font = 'bold 86px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Create intense glow effect
  createIceGlowEffect(ctx, text, width, height, glowGradient);
  // Add light rays and glow effects
  iceglowlogoAddLightRays(ctx, width, height);
  // Add particle glow effects
  iceglowlogoAddGlowParticles(ctx, width, height);
  // Add crystal glow effects
  addCrystalGlow(ctx, text, width, height);
  // Add radiant border
  drawRadiantBorder(ctx, width, height);
  // Add June-X signature
  iceglowlogoAddSignature(ctx, width, height);
  iceglowlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw glowing background for ice glow logo
 */
function drawGlowingBackground(ctx, width, height) {
  // Create deep night gradient
  const radialGradient = ctx.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 1.2,
  );
  radialGradient.addColorStop(0, '#001a33');
  radialGradient.addColorStop(0.3, '#000a1a');
  radialGradient.addColorStop(0.7, '#000514');
  radialGradient.addColorStop(1, '#000000');
  ctx.fillStyle = radialGradient;
  ctx.fillRect(0, 0, width, height);
  // Add starfield for glow contrast
  ctx.fillStyle = '#FFFFFF';
  for (let i = 0; i < 100; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 1.5;
    const alpha = 0.3 + Math.random() * 0.7;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;
  // Add aurora effect
  const aurora = ctx.createLinearGradient(0, 0, 0, height);
  aurora.addColorStop(0, 'rgba(0, 100, 255, 0.1)');
  aurora.addColorStop(0.5, 'rgba(0, 200, 255, 0.05)');
  aurora.addColorStop(1, 'rgba(0, 150, 255, 0.08)');
  ctx.fillStyle = aurora;
  ctx.fillRect(0, 0, width, height);
  // Add nebula clouds
  addNebulaClouds(ctx, width, height);
}

/**
 * Add nebula cloud effects
 */
function addNebulaClouds(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  const clouds = [
    {
      x: width * 0.2,
      y: height * 0.3,
      size: 120,
      color: 'rgba(0, 100, 255, 0.4)',
    },
    {
      x: width * 0.7,
      y: height * 0.2,
      size: 90,
      color: 'rgba(0, 150, 255, 0.3)',
    },
    {
      x: width * 0.3,
      y: height * 0.7,
      size: 110,
      color: 'rgba(0, 80, 255, 0.35)',
    },
    {
      x: width * 0.8,
      y: height * 0.6,
      size: 80,
      color: 'rgba(0, 120, 255, 0.25)',
    },
  ];
  clouds.forEach((cloud) => {
    const gradient = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, cloud.size);
    gradient.addColorStop(0, cloud.color);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cloud.x, cloud.y, cloud.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Create intense ice glow effect
 */
function createIceGlowEffect(ctx, text, width, height, glowGradient) {
  const centerX = width / 2;
  const centerY = height / 2;
  // Multiple glow layers for intense effect
  const glowLayers = [
    {
      blur: 50,
      alpha: 0.3,
      offset: 0,
      color: '#00D8FF',
    },
    {
      blur: 40,
      alpha: 0.4,
      offset: 0,
      color: '#20E0FF',
    },
    {
      blur: 30,
      alpha: 0.5,
      offset: 0,
      color: '#48E8FF',
    },
    {
      blur: 20,
      alpha: 0.6,
      offset: 0,
      color: '#80F0FF',
    },
    {
      blur: 10,
      alpha: 0.7,
      offset: 0,
      color: '#B8F8FF',
    },
  ];
  for (const layer of glowLayers) {
    ctx.shadowColor = layer.color;
    ctx.shadowBlur = layer.blur;
    ctx.fillStyle = `rgba(255, 255, 255, ${layer.alpha})`;
    ctx.fillText(text.toUpperCase(), centerX, centerY + layer.offset);
  }
  // Main glowing text
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.fillStyle = glowGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Inner glow with screen blend
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = 'rgba(180, 240, 255, 0.6)';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  ctx.restore();
  // Edge glow
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 1.5;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
}

/**
 * Add light rays for glow effect
 */
function iceglowlogoAddLightRays(ctx, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  ctx.globalAlpha = 0.4;
  // Radiant light rays
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const length = 450;
    const pulse = Math.sin(Date.now() * 0.001 + i) * 0.2 + 0.8;
    const gradient = ctx.createLinearGradient(
      centerX,
      centerY,
      centerX + Math.cos(angle) * length,
      centerY + Math.sin(angle) * length,
    );
    gradient.addColorStop(0, `rgba(0, 216, 255, ${0.9 * pulse})`);
    gradient.addColorStop(0.7, `rgba(0, 150, 255, ${0.5 * pulse})`);
    gradient.addColorStop(1, 'transparent');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(centerX + Math.cos(angle) * length, centerY + Math.sin(angle) * length);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add particle glow effects
 */
function iceglowlogoAddGlowParticles(ctx, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  ctx.globalAlpha = 0.8;
  // Glowing particles around center
  for (let i = 0; i < 60; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 50 + Math.random() * 200;
    const size = 1 + Math.random() * 4;
    const pulse = Math.sin(Date.now() * 0.002 + i) * 0.3 + 0.7;
    const x = centerX + Math.cos(angle) * distance;
    const y = centerY + Math.sin(angle) * distance;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, size * 3);
    gradient.addColorStop(0, `rgba(0, 216, 255, ${0.9 * pulse})`);
    gradient.addColorStop(0.5, `rgba(0, 150, 255, ${0.6 * pulse})`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, size * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Add sparkle particles
  for (let i = 0; i < 25; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 2 + Math.random() * 3;
    const brightness = 0.7 + Math.random() * 0.3;
    ctx.fillStyle = `rgba(255, 255, 255, ${brightness})`;
    // Star shape
    ctx.beginPath();
    for (let j = 0; j < 5; j++) {
      const angle = (j * Math.PI * 2) / 5;
      const spike = size;
      const indent = size * 0.4;
      ctx.lineTo(x + Math.cos(angle) * spike, y + Math.sin(angle) * spike);
      ctx.lineTo(
        x + Math.cos(angle + Math.PI / 5) * indent,
        y + Math.sin(angle + Math.PI / 5) * indent,
      );
    }
    ctx.closePath();
    ctx.fill();
    // Add bloom to sparkles
    ctx.shadowColor = 'rgba(0, 216, 255, 0.8)';
    ctx.shadowBlur = 10;
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add crystal glow effects to text
 */
function addCrystalGlow(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  ctx.save();
  ctx.globalAlpha = 0.9;
  // Crystal glow points on text
  const glowPoints = [
    {
      x: -0.35,
      y: -0.3,
      size: 6,
      intensity: 0.9,
    },
    {
      x: -0.2,
      y: -0.4,
      size: 7,
      intensity: 1.0,
    },
    {
      x: -0.05,
      y: -0.35,
      size: 5,
      intensity: 0.8,
    },
    {
      x: 0.1,
      y: -0.4,
      size: 6,
      intensity: 0.9,
    },
    {
      x: 0.25,
      y: -0.3,
      size: 5,
      intensity: 0.8,
    },
    {
      x: 0.35,
      y: -0.25,
      size: 4,
      intensity: 0.7,
    },
    {
      x: -0.3,
      y: 0.2,
      size: 3,
      intensity: 0.6,
    },
    {
      x: 0.25,
      y: 0.25,
      size: 3,
      intensity: 0.6,
    },
  ];
  glowPoints.forEach((point) => {
    const x = centerX + (point.x * textWidth) / 2;
    const y = centerY + point.y * 45;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, point.size * 2);
    gradient.addColorStop(0, `rgba(255, 255, 255, ${point.intensity})`);
    gradient.addColorStop(0.7, `rgba(0, 216, 255, ${point.intensity * 0.7})`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, point.size * 2, 0, Math.PI * 2);
    ctx.fill();
    // Intense core
    ctx.fillStyle = `rgba(255, 255, 255, ${point.intensity})`;
    ctx.beginPath();
    ctx.arc(x, y, point.size * 0.5, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw radiant border
 */
function drawRadiantBorder(ctx, width, height) {
  // Outer glowing border
  const outerBorder = ctx.createLinearGradient(0, 0, width, height);
  outerBorder.addColorStop(0, '#B8F8FF');
  outerBorder.addColorStop(0.25, '#80F0FF');
  outerBorder.addColorStop(0.5, '#20E0FF');
  outerBorder.addColorStop(0.75, '#80F0FF');
  outerBorder.addColorStop(1, '#B8F8FF');
  ctx.strokeStyle = outerBorder;
  ctx.lineWidth = 8;
  ctx.shadowColor = 'rgba(0, 216, 255, 0.8)';
  ctx.shadowBlur = 25;
  ctx.strokeRect(12, 12, width - 24, height - 24);
  // Middle glow line
  ctx.strokeStyle = 'rgba(180, 240, 255, 0.6)';
  ctx.lineWidth = 3;
  ctx.shadowBlur = 15;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Inner radiant line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.lineWidth = 1;
  ctx.shadowBlur = 0;
  ctx.strokeRect(28, 28, width - 56, height - 56);
  // Add corner glow accents
  addCornerGlow(ctx, width, height);
}

/**
 * Add corner glow accents
 */
function addCornerGlow(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  const corners = [
    {
      x: 25,
      y: 25,
    },
    {
      x: width - 25,
      y: 25,
    },
    {
      x: 25,
      y: height - 25,
    },
    {
      x: width - 25,
      y: height - 25,
    },
  ];
  corners.forEach((corner) => {
    const gradient = ctx.createRadialGradient(corner.x, corner.y, 0, corner.x, corner.y, 20);
    gradient.addColorStop(0, 'rgba(0, 216, 255, 0.9)');
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(corner.x, corner.y, 20, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add June-X signature
 */
function iceglowlogoAddSignature(ctx, width, height) {
  ctx.save();
  // Position signature at bottom right
  const signatureX = width - 120;
  const signatureY = height - 20;
  // Signature style - small, italic, glowing cyan
  ctx.font = 'italic 12px "Arial"';
  ctx.fillStyle = 'rgba(0, 216, 255, 0.8)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  // Add glow to signature
  ctx.shadowColor = 'rgba(0, 150, 255, 0.6)';
  ctx.shadowBlur = 5;
  // Add signature
  ctx.fillText(`by ${iceglowlogoGetBotName()}`, signatureX, signatureY);
  // Add subtle glowing underline
  ctx.strokeStyle = 'rgba(0, 216, 255, 0.5)';
  ctx.lineWidth = 0.8;
  const textWidth = ctx.measureText(`by ${iceglowlogoGetBotName()}`).width;
  ctx.beginPath();
  ctx.moveTo(signatureX - textWidth, signatureY + 2);
  ctx.lineTo(signatureX, signatureY + 2);
  ctx.stroke();
  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.restore();
}

// Helpers for .il

const icelogoGetBotName = getBotName;

const icelogoGetFooter = getFooter;

const icelogoAddWatermark = addWatermark;

/**
 * Generate frozen ice crystal logo
 */
async function generateIceLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create deep blue frozen background
  ctx.fillStyle = '#0a1428';
  ctx.fillRect(0, 0, width, height);
  // Add frozen background effects
  drawFrozenBackground(ctx, width, height);
  // Create ice crystal gradient
  const iceGradient = ctx.createLinearGradient(0, 100, 0, 300);
  iceGradient.addColorStop(0, '#FFFFFF');
  // Bright ice
  iceGradient.addColorStop(0.2, '#E8F4FF');
  // Light blue ice
  iceGradient.addColorStop(0.4, '#C8E8FF');
  // Crystal ice
  iceGradient.addColorStop(0.6, '#A0D8FF');
  // Medium ice
  iceGradient.addColorStop(0.8, '#78C8FF');
  // Deep ice
  iceGradient.addColorStop(1, '#50B8FF');
  // Frozen base

  // Main text with crystal ice effect
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Create frozen 3D ice effect
  createFrozenIceEffect(ctx, text, width, height, iceGradient);
  // Add ice crystal facets
  addIceFacets(ctx, text, width, height);
  // Add frost and snow effects
  addFrostEffects(ctx, width, height);
  // Add frozen border
  drawFrozenBorder(ctx, width, height);
  // Add June-X signature
  icelogoAddSignature(ctx, width, height);
  icelogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw frozen background for ice logo
 */
function drawFrozenBackground(ctx, width, height) {
  // Create frozen blue gradient
  const radialGradient = ctx.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 1.5,
  );
  radialGradient.addColorStop(0, '#1a2a4a');
  radialGradient.addColorStop(0.4, '#0a1a3a');
  radialGradient.addColorStop(0.8, '#050a28');
  radialGradient.addColorStop(1, '#000518');
  ctx.fillStyle = radialGradient;
  ctx.fillRect(0, 0, width, height);
  // Add snowflake pattern
  ctx.strokeStyle = 'rgba(200, 230, 255, 0.1)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    drawSnowflake(ctx, x, y, 2 + Math.random() * 4);
  }
  // Add frost crystals
  ctx.fillStyle = 'rgba(180, 220, 255, 0.2)';
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 3;
    drawIceCrystal(ctx, x, y, size);
  }
}

/**
 * Create frozen ice crystal effect
 */
function createFrozenIceEffect(ctx, text, width, height, iceGradient) {
  const centerX = width / 2;
  const centerY = height / 2;
  const depth = 8;
  // Crystal shadow layers
  for (let i = depth; i > 0; i--) {
    const offset = i * 1.2;
    const alpha = 0.05 + (i / depth) * 0.2;
    const blueTone = 150 - i * 15;
    ctx.fillStyle = `rgba(0, ${blueTone}, 255, ${alpha})`;
    ctx.fillText(text.toUpperCase(), centerX + offset, centerY + offset);
  }
  // Main ice text
  ctx.fillStyle = iceGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Crystal edge highlights
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = 1.2;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
}

/**
 * Add ice crystal facets
 */
function addIceFacets(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  ctx.save();
  ctx.globalAlpha = 0.7;
  // Add crystal reflection points
  const facetPoints = [
    {
      x: -0.3,
      y: -0.3,
      size: 4,
    },
    {
      x: -0.15,
      y: -0.4,
      size: 5,
    },
    {
      x: 0,
      y: -0.35,
      size: 3,
    },
    {
      x: 0.15,
      y: -0.4,
      size: 4,
    },
    {
      x: 0.3,
      y: -0.3,
      size: 3,
    },
    {
      x: -0.25,
      y: 0.2,
      size: 2,
    },
    {
      x: 0.2,
      y: 0.25,
      size: 2,
    },
  ];
  facetPoints.forEach((point) => {
    const x = centerX + (point.x * textWidth) / 2;
    const y = centerY + point.y * 40;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x, y, point.size, 0, Math.PI * 2);
    ctx.fill();
    // Add bloom to facets
    ctx.shadowColor = 'rgba(180, 220, 255, 0.8)';
    ctx.shadowBlur = 8;
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add frost and snow effects
 */
function addFrostEffects(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.8;
  // Add falling snow
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 2;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  // Add frost breath effect
  const breath = ctx.createLinearGradient(0, height * 0.6, 0, height);
  breath.addColorStop(0, 'rgba(200, 230, 255, 0.3)');
  breath.addColorStop(1, 'transparent');
  ctx.fillStyle = breath;
  ctx.fillRect(0, height * 0.6, width, height * 0.4);
  ctx.restore();
}

/**
 * Draw frozen border
 */
function drawFrozenBorder(ctx, width, height) {
  // Ice crystal border
  const borderGradient = ctx.createLinearGradient(0, 0, width, height);
  borderGradient.addColorStop(0, '#A0D8FF');
  borderGradient.addColorStop(0.5, '#78C8FF');
  borderGradient.addColorStop(1, '#A0D8FF');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 6;
  ctx.shadowColor = 'rgba(0, 150, 255, 0.4)';
  ctx.shadowBlur = 15;
  ctx.strokeRect(18, 18, width - 36, height - 36);
  // Inner frost line
  ctx.strokeStyle = 'rgba(200, 230, 255, 0.4)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(30, 30, width - 60, height - 60);
}

/**
 * Draw snowflake
 */
function drawSnowflake(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, size);
    ctx.stroke();
    // Side branches
    ctx.beginPath();
    ctx.moveTo(-size * 0.3, size * 0.3);
    ctx.lineTo(size * 0.3, size * 0.7);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw ice crystal
 */
function drawIceCrystal(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  // Diamond shape
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.7, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.7, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Add June-X signature
 */
function icelogoAddSignature(ctx, width, height) {
  ctx.save();
  // Position signature at bottom right
  const signatureX = width - 120;
  const signatureY = height - 20;
  // Signature style - small, italic, icy color
  ctx.font = 'italic 12px "Arial"';
  ctx.fillStyle = 'rgba(160, 200, 255, 0.7)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  // Add signature
  ctx.fillText(`by ${icelogoGetBotName()}`, signatureX, signatureY);
  // Add subtle icy underline
  ctx.strokeStyle = 'rgba(160, 200, 255, 0.4)';
  ctx.lineWidth = 0.5;
  const textWidth = ctx.measureText(`by ${icelogoGetBotName()}`).width;
  ctx.beginPath();
  ctx.moveTo(signatureX - textWidth, signatureY + 2);
  ctx.lineTo(signatureX, signatureY + 2);
  ctx.stroke();
  ctx.restore();
}

// Helpers for .ll

const lightninglogoGetBotName = getBotName;

const lightninglogoGetFooter = getFooter;

const lightninglogoAddWatermark = addWatermark;

/**
 * Generate realistic lightning logo with storm effects
 */
async function generateLightningLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create stormy background
  createStormBackground(ctx, width, height);
  // Generate multiple realistic lightning bolts
  const mainBolts = generateLightningBolts(ctx, width, height);
  // Add lightning glow and electrical effects
  addLightningGlow(ctx, mainBolts);
  addElectricalArcs(ctx, width, height);
  // Create electrified text
  drawElectrifiedText(ctx, text, width, height);
  // Add storm clouds
  addStormClouds(ctx, width, height);
  // Add rain effects
  addRainEffects(ctx, width, height);
  // Add energy particles
  addEnergyParticles(ctx, width, height);
  // Add border and signature
  drawElectricBorder(ctx, width, height);
  addLightningSignature(ctx, width, height);
  lightninglogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create stormy background with dark gradients
 */
function createStormBackground(ctx, width, height) {
  // Dark storm cloud gradient
  const stormGradient = ctx.createLinearGradient(0, 0, 0, height);
  stormGradient.addColorStop(0, '#0a0a1a');
  stormGradient.addColorStop(0.3, '#1a1a2a');
  stormGradient.addColorStop(0.6, '#2a2a3a');
  stormGradient.addColorStop(1, '#1a1a2a');
  ctx.fillStyle = stormGradient;
  ctx.fillRect(0, 0, width, height);
  // Add distant lightning flashes in background
  addBackgroundLightningFlashes(ctx, width, height);
}

/**
 * Generate realistic lightning bolts
 */
function generateLightningBolts(ctx, width, height) {
  const bolts = [];
  // Main dramatic lightning bolt
  const mainBolt = createLightningBolt(
    ctx,
    width * 0.7,
    height * 0.1,
    width * 0.3,
    height * 0.9,
    5,
    0.7,
  );
  bolts.push(mainBolt);
  // Secondary bolts
  bolts.push(
    createLightningBolt(ctx, width * 0.8, height * 0.05, width * 0.5, height * 0.7, 4, 0.5),
  );
  bolts.push(
    createLightningBolt(ctx, width * 0.6, height * 0.15, width * 0.2, height * 0.8, 3, 0.4),
  );
  // Branching small bolts
  for (let i = 0; i < 8; i++) {
    const startX = width * 0.7 + (Math.random() - 0.5) * 100;
    const startY = height * 0.1 + Math.random() * height * 0.3;
    const endX = width * 0.3 + (Math.random() - 0.5) * 200;
    const endY = height * 0.7 + Math.random() * height * 0.2;
    bolts.push(createLightningBolt(ctx, startX, startY, endX, endY, 2, 0.3));
  }
  return bolts;
}

/**
 * Create a single realistic lightning bolt
 */
function createLightningBolt(ctx, startX, startY, endX, endY, detail, intensity) {
  ctx.save();
  // Generate lightning path with fractal algorithm
  const points = generateLightningPath(startX, startY, endX, endY, detail);
  // Draw main lightning core
  ctx.strokeStyle = `rgba(255, 255, 255, ${intensity})`;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.stroke();
  // Draw brighter inner core
  ctx.strokeStyle = `rgba(200, 220, 255, ${intensity * 1.2})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.stroke();
  ctx.restore();
  return {
    points: points,
    intensity: intensity,
    startX: startX,
    startY: startY,
    endX: endX,
    endY: endY,
  };
}

/**
 * Generate fractal lightning path using midpoint displacement
 */
function generateLightningPath(startX, startY, endX, endY, detail) {
  const points = [
    {
      x: startX,
      y: startY,
    },
  ];
  // Recursive function to add detail
  function subdivide(point1, point2, depth) {
    if (depth <= 0) return;
    const midX = (point1.x + point2.x) / 2;
    const midY = (point1.y + point2.y) / 2;
    // Displace midpoint
    const displacement = (Math.random() - 0.5) * (50 / depth);
    const angle = Math.atan2(point2.y - point1.y, point2.x - point1.x);
    const displaceX = midX + Math.cos(angle + Math.PI / 2) * displacement;
    const displaceY = midY + Math.sin(angle + Math.PI / 2) * displacement;
    const midPoint = {
      x: displaceX,
      y: displaceY,
    };
    // Recursively subdivide both segments
    subdivide(point1, midPoint, depth - 1);
    points.push(midPoint);
    subdivide(midPoint, point2, depth - 1);
  }
  subdivide(
    {
      x: startX,
      y: startY,
    },
    {
      x: endX,
      y: endY,
    },
    detail,
  );
  points.push({
    x: endX,
    y: endY,
  });
  return points;
}

/**
 * Add glowing effects around lightning bolts
 */
function addLightningGlow(ctx, bolts) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  bolts.forEach((bolt) => {
    // Outer glow
    const glowGradient = ctx.createRadialGradient(
      bolt.startX,
      bolt.startY,
      0,
      bolt.startX,
      bolt.startY,
      100,
    );
    glowGradient.addColorStop(0, `rgba(100, 150, 255, ${bolt.intensity * 0.3})`);
    glowGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = glowGradient;
    ctx.beginPath();
    ctx.arc(bolt.startX, bolt.startY, 100, 0, Math.PI * 2);
    ctx.fill();
    // Bolt path glow
    ctx.strokeStyle = `rgba(80, 120, 255, ${bolt.intensity * 0.4})`;
    ctx.lineWidth = 20;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bolt.points[0].x, bolt.points[0].y);
    for (let i = 1; i < bolt.points.length; i++) {
      ctx.lineTo(bolt.points[i].x, bolt.points[i].y);
    }
    ctx.stroke();
    // Intense core glow
    ctx.strokeStyle = `rgba(150, 200, 255, ${bolt.intensity * 0.6})`;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(bolt.points[0].x, bolt.points[0].y);
    for (let i = 1; i < bolt.points.length; i++) {
      ctx.lineTo(bolt.points[i].x, bolt.points[i].y);
    }
    ctx.stroke();
  });
  ctx.restore();
}

/**
 * Add electrical arcs and sparks
 */
function addElectricalArcs(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Create electrical arcs around the main area
  for (let i = 0; i < 15; i++) {
    const arcX = width * 0.3 + Math.random() * width * 0.4;
    const arcY = height * 0.4 + Math.random() * height * 0.3;
    const arcSize = 20 + Math.random() * 50;
    drawElectricalArc(ctx, arcX, arcY, arcSize);
  }
  // Add ground strikes
  for (let i = 0; i < 5; i++) {
    const groundX = width * 0.2 + Math.random() * width * 0.6;
    const groundY = height * 0.85;
    drawGroundStrike(ctx, groundX, groundY);
  }
  ctx.restore();
}

/**
 * Draw individual electrical arc
 */
function drawElectricalArc(ctx, x, y, size) {
  const points = [];
  points.push({
    x: x,
    y: y,
  });
  // Generate random arc path
  for (let i = 0; i < 8; i++) {
    points.push({
      x: x + (Math.random() - 0.5) * size * 2,
      y: y + (Math.random() - 0.5) * size,
    });
  }
  // Draw arc with electric colors
  const arcColors = [
    'rgba(100, 150, 255, 0.8)',
    'rgba(150, 200, 255, 0.6)',
    'rgba(200, 230, 255, 0.4)',
  ];
  arcColors.forEach((color, index) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 3 - index;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.stroke();
  });
  // Add spark particles at arc ends
  addSparkParticles(ctx, points[points.length - 1].x, points[points.length - 1].y);
}

/**
 * Draw ground strike effect
 */
function drawGroundStrike(ctx, x, y) {
  // Ground impact glow
  const groundGlow = ctx.createRadialGradient(x, y, 0, x, y, 60);
  groundGlow.addColorStop(0, 'rgba(100, 150, 255, 0.6)');
  groundGlow.addColorStop(0.5, 'rgba(80, 120, 255, 0.3)');
  groundGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = groundGlow;
  ctx.beginPath();
  ctx.arc(x, y, 60, 0, Math.PI * 2);
  ctx.fill();
  // Ground cracks
  ctx.strokeStyle = 'rgba(200, 220, 255, 0.8)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const length = 15 + Math.random() * 25;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  addSparkParticles(ctx, x, y);
}

/**
 * Add spark particles around points
 */
function addSparkParticles(ctx, x, y) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 8; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 5 + Math.random() * 20;
    const size = 1 + Math.random() * 3;
    const sparkX = x + Math.cos(angle) * distance;
    const sparkY = y + Math.sin(angle) * distance;
    // Spark glow
    ctx.fillStyle = `rgba(150, 200, 255, 0.8)`;
    ctx.beginPath();
    ctx.arc(sparkX, sparkY, size * 2, 0, Math.PI * 2);
    ctx.fill();
    // Spark core
    ctx.fillStyle = `rgba(255, 255, 255, 1)`;
    ctx.beginPath();
    ctx.arc(sparkX, sparkY, size * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw electrified text with lightning effects
 */
function drawElectrifiedText(ctx, text, width, height) {
  const centerX = width * 0.35;
  const centerY = height * 0.6;
  ctx.save();
  // Text electric glow
  ctx.shadowColor = 'rgba(100, 150, 255, 0.8)';
  ctx.shadowBlur = 40;
  // Main text with electric blue gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 100,
    centerY - 50,
    centerX + 100,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#ffffff');
  textGradient.addColorStop(0.3, '#aaccff');
  textGradient.addColorStop(0.7, '#6688ff');
  textGradient.addColorStop(1, '#4466cc');
  ctx.font = 'bold 70px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Electric outline
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(200, 220, 255, 0.9)';
  ctx.lineWidth = 3;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Add lightning effects to text
  addTextLightning(ctx, text, centerX, centerY);
  ctx.restore();
}

/**
 * Add lightning effects to the text characters
 */
function addTextLightning(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Measure text to position lightning accurately
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 70;
  // Approximate font size

  // Add small lightning bolts to text edges
  for (let i = 0; i < text.length * 2; i++) {
    const charPos = i / (text.length * 2);
    const x = centerX - textWidth / 2 + textWidth * charPos;
    const y = centerY - textHeight / 2 + Math.random() * textHeight;
    if (Math.random() > 0.7) {
      const boltLength = 10 + Math.random() * 30;
      const angle = Math.random() * Math.PI * 2;
      ctx.strokeStyle = `rgba(150, 200, 255, ${0.3 + Math.random() * 0.4})`;
      ctx.lineWidth = 1 + Math.random() * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * boltLength, y + Math.sin(angle) * boltLength);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Add storm clouds
 */
function addStormClouds(ctx, width, height) {
  ctx.save();
  // Main storm cloud
  const cloudGradient = ctx.createLinearGradient(0, height * 0.2, 0, height * 0.5);
  cloudGradient.addColorStop(0, 'rgba(40, 40, 60, 0.9)');
  cloudGradient.addColorStop(1, 'rgba(20, 20, 40, 0.7)');
  ctx.fillStyle = cloudGradient;
  // Draw cloud shape
  ctx.beginPath();
  ctx.moveTo(width * 0.1, height * 0.3);
  // Cloud curves with turbulence
  for (let i = 0; i <= 10; i++) {
    const x = width * 0.1 + (i / 10) * width * 0.8;
    const y = height * 0.3 + Math.sin(i * 0.8) * 20 - Math.random() * 10;
    ctx.lineTo(x, y);
  }
  for (let i = 10; i >= 0; i--) {
    const x = width * 0.1 + (i / 10) * width * 0.8;
    const y = height * 0.5 + Math.cos(i * 0.5) * 15 + Math.random() * 10;
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  // Cloud highlights
  ctx.strokeStyle = 'rgba(80, 80, 120, 0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/**
 * Add rain effects
 */
function addRainEffects(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  for (let i = 0; i < 200; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const length = 10 + Math.random() * 20;
    const angle = Math.PI * 0.2;
    // Slight angle for wind

    ctx.strokeStyle = `rgba(150, 180, 220, ${0.3 + Math.random() * 0.4})`;
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add background lightning flashes
 */
function addBackgroundLightningFlashes(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.globalCompositeOperation = 'screen';
  // Random background flashes
  for (let i = 0; i < 3; i++) {
    const flashX = Math.random() * width;
    const flashY = Math.random() * height * 0.5;
    const flashSize = 100 + Math.random() * 200;
    const flashGradient = ctx.createRadialGradient(flashX, flashY, 0, flashX, flashY, flashSize);
    flashGradient.addColorStop(0, 'rgba(100, 150, 255, 0.4)');
    flashGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = flashGradient;
    ctx.beginPath();
    ctx.arc(flashX, flashY, flashSize, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add energy particles floating in air
 */
function addEnergyParticles(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 4;
    const alpha = 0.3 + Math.random() * 0.5;
    // Energy particle with electric color
    ctx.fillStyle = `rgba(100, 180, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Particle glow
    ctx.fillStyle = `rgba(150, 200, 255, ${alpha * 0.3})`;
    ctx.beginPath();
    ctx.arc(x, y, size * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw electric border
 */
function drawElectricBorder(ctx, width, height) {
  ctx.save();
  // Electric blue border with glow
  const borderGradient = ctx.createLinearGradient(0, 0, width, height);
  borderGradient.addColorStop(0, '#4466cc');
  borderGradient.addColorStop(0.5, '#88aaff');
  borderGradient.addColorStop(1, '#4466cc');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 8;
  ctx.shadowColor = 'rgba(100, 150, 255, 0.8)';
  ctx.shadowBlur = 25;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner electric pulse
  ctx.strokeStyle = 'rgba(200, 220, 255, 0.6)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 15;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  ctx.restore();
}

/**
 * Add lightning-themed signature
 */
function addLightningSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 110;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.fillStyle = 'rgba(150, 200, 255, 0.9)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(100, 150, 255, 0.6)';
  ctx.shadowBlur = 15;
  ctx.fillText(`by ${lightninglogoGetBotName()}`, signatureX, signatureY);
  // Small lightning bolt next to signature
  ctx.strokeStyle = 'rgba(200, 220, 255, 0.8)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(signatureX + 5, signatureY - 10);
  ctx.lineTo(signatureX - 15, signatureY + 5);
  ctx.lineTo(signatureX - 5, signatureY);
  ctx.lineTo(signatureX - 25, signatureY + 15);
  ctx.stroke();
  ctx.restore();
}

// Helpers for .ml

const matrixlogoGetBotName = getBotName;

const matrixlogoGetFooter = getFooter;

const matrixlogoAddWatermark = addWatermark;

/**
 * Generate Matrix-style digital rain logo
 */
async function generateMatrixLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create black background
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  // Generate digital rain effect
  generateDigitalRain(ctx, width, height);
  // Create Matrix-style text with digital effects
  createMatrixText(ctx, text, width, height);
  // Add scan lines and digital artifacts
  addMatrixEffects(ctx, width, height);
  // Add binary code background
  addBinaryBackground(ctx, width, height);
  matrixlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Generate the iconic digital rain effect
 */
function generateDigitalRain(ctx, width, height) {
  const columns = Math.floor(width / 20);
  const drops = Array(columns).fill(1);
  // Create multiple layers of digital rain
  for (let layer = 0; layer < 3; layer++) {
    const speed = 2 + layer;
    const charSize = 12 - layer * 2;
    const brightness = 0.3 + layer * 0.2;
    ctx.font = `${charSize}px "Courier New", monospace`;
    for (let i = 0; i < drops.length; i++) {
      // Random characters (Katakana, numbers, symbols)
      const chars = 'ｦｧｨｩｪｫｬｭｮｯｰｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789#$%&@*';
      const char = chars[Math.floor(Math.random() * chars.length)];
      const x = i * 20;
      const y = drops[i] * charSize;
      // Fading effect - characters get brighter as they "fall"
      const distanceFromTop = y / height;
      const alpha = brightness * (1 - distanceFromTop);
      // Green color with varying brightness
      const greenValue = Math.floor(100 + 155 * (1 - distanceFromTop));
      ctx.fillStyle = `rgba(0, ${greenValue}, 0, ${alpha})`;
      ctx.fillText(char, x, y);
      // Reset drop when it reaches bottom or randomly
      if (y > height && Math.random() > 0.975) {
        drops[i] = 0;
      }
      drops[i]++;
    }
  }
}

/**
 * Create Matrix-style text with digital glitch effects
 */
function createMatrixText(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  // Create multiple layers for digital effect
  for (let layer = 0; layer < 5; layer++) {
    const offsetX = (Math.random() - 0.5) * 4;
    const offsetY = (Math.random() - 0.5) * 4;
    const alpha = 0.1 + layer * 0.1;
    // Different green shades for each layer
    const greenShades = ['#00FF00', '#00CC00', '#009900', '#00FF66', '#66FF00'];
    ctx.fillStyle = `${greenShades[layer]}${Math.floor(alpha * 255)
      .toString(16)
      .padStart(2, '0')}`;
    ctx.font = 'bold 70px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.toUpperCase(), centerX + offsetX, centerY + offsetY);
  }
  // Main text with bright green glow
  ctx.fillStyle = '#00FF00';
  ctx.font = 'bold 72px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Digital glow effect
  ctx.shadowColor = '#00FF00';
  ctx.shadowBlur = 20;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  // Add digital artifacts around text
  addTextGlitches(ctx, text, width, height);
}

/**
 * Add digital glitches and artifacts around text
 */
function addTextGlitches(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  ctx.save();
  // Digital corruption effects
  for (let i = 0; i < 15; i++) {
    const x = centerX - textWidth / 2 + Math.random() * textWidth;
    const y = centerY - 35 + Math.random() * 70;
    const width = 2 + Math.random() * 8;
    const height = 1 + Math.random() * 3;
    const alpha = 0.3 + Math.random() * 0.7;
    ctx.fillStyle = `rgba(0, 255, 0, ${alpha})`;
    ctx.fillRect(x, y, width, height);
  }
  // Binary code streaming from text
  const binaryChars = '01';
  for (let i = 0; i < 8; i++) {
    const startX = centerX - textWidth / 2 + Math.random() * textWidth;
    const startY = centerY + 40;
    const length = 10 + Math.floor(Math.random() * 20);
    const speed = 2 + Math.random() * 3;
    ctx.font = '12px "Courier New", monospace';
    ctx.fillStyle = '#00FF00';
    for (let j = 0; j < length; j++) {
      const char = binaryChars[Math.floor(Math.random() * binaryChars.length)];
      const alpha = 1 - j / length;
      ctx.globalAlpha = alpha;
      ctx.fillText(char, startX, startY + j * speed);
    }
    ctx.globalAlpha = 1.0;
  }
  ctx.restore();
}

/**
 * Add Matrix visual effects (scan lines, etc.)
 */
function addMatrixEffects(ctx, width, height) {
  // Scan lines
  ctx.strokeStyle = 'rgba(0, 255, 0, 0.1)';
  ctx.lineWidth = 1;
  for (let y = 0; y < height; y += 4) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  // Digital static
  for (let i = 0; i < 200; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 2;
    const alpha = 0.1 + Math.random() * 0.3;
    ctx.fillStyle = `rgba(0, 255, 0, ${alpha})`;
    ctx.fillRect(x, y, size, size);
  }
  // Screen flicker effect
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const w = 50 + Math.random() * 100;
    const h = 2 + Math.random() * 5;
    const alpha = 0.05 + Math.random() * 0.1;
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.fillRect(x, y, w, h);
  }
}

/**
 * Add binary code background pattern
 */
function addBinaryBackground(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.font = '10px "Courier New", monospace';
  ctx.fillStyle = '#00FF00';
  const binaryChars = '01';
  const columns = Math.floor(width / 15);
  const rows = Math.floor(height / 15);
  for (let x = 0; x < columns; x++) {
    for (let y = 0; y < rows; y++) {
      // Only place some binary characters randomly
      if (Math.random() > 0.7) {
        const char = binaryChars[Math.floor(Math.random() * binaryChars.length)];
        ctx.fillText(char, x * 15, y * 15);
      }
    }
  }
  ctx.restore();
}

/**
 * Alternative: Simple Matrix logo
 */

// Helpers for .mol

const moonlogoGetBotName = getBotName;

const moonlogoGetFooter = getFooter;

const moonlogoAddWatermark = addWatermark;

/**
 * Generate realistic moon logo with cosmic effects
 */
async function generateMoonLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create deep space background
  createDeepSpaceBackground(ctx, width, height);
  // Generate realistic moon
  const moonSize = 120;
  const moonX = width * 0.75;
  const moonY = height * 0.3;
  drawRealisticMoon(ctx, moonX, moonY, moonSize);
  // Add moon glow and atmospheric effects
  addMoonGlow(ctx, moonX, moonY, moonSize);
  addLensFlare(ctx, moonX, moonY, moonSize);
  // Create cosmic text with moon-inspired colors
  drawCosmicText(ctx, text, width, height);
  // Add stars and celestial elements
  addDetailedStars(ctx, width, height);
  addShootingStars(ctx, width, height);
  // Add cosmic dust and nebulae
  addCosmicDust(ctx, width, height);
  addNebulaBackground(ctx, width, height);
  // Add border and signature
  drawCosmicBorder(ctx, width, height);
  addMoonSignature(ctx, width, height);
  moonlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create deep space background with gradient
 */
function createDeepSpaceBackground(ctx, width, height) {
  // Deep space gradient
  const spaceGradient = ctx.createRadialGradient(
    width * 0.3,
    height * 0.3,
    0,
    width,
    height,
    Math.max(width, height) * 0.8,
  );
  spaceGradient.addColorStop(0, '#0a0a2a');
  spaceGradient.addColorStop(0.4, '#070720');
  spaceGradient.addColorStop(0.7, '#050515');
  spaceGradient.addColorStop(1, '#000005');
  ctx.fillStyle = spaceGradient;
  ctx.fillRect(0, 0, width, height);
  // Add distant galaxy clouds
  addGalaxyClouds(ctx, width, height);
}

/**
 * Draw realistic moon with craters and texture
 */
function drawRealisticMoon(ctx, centerX, centerY, size) {
  ctx.save();
  // Moon glow base
  const glowGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, size * 1.5);
  glowGradient.addColorStop(0, 'rgba(200, 200, 210, 0.3)');
  glowGradient.addColorStop(0.7, 'rgba(150, 150, 170, 0.1)');
  glowGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = glowGradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, size * 1.5, 0, Math.PI * 2);
  ctx.fill();
  // Main moon sphere with realistic lighting
  const moonGradient = ctx.createRadialGradient(
    centerX - size * 0.3,
    centerY - size * 0.2,
    0,
    centerX,
    centerY,
    size,
  );
  moonGradient.addColorStop(0, '#e8e8e8');
  moonGradient.addColorStop(0.3, '#d0d0d0');
  moonGradient.addColorStop(0.6, '#b0b0b0');
  moonGradient.addColorStop(1, '#8a8a8a');
  ctx.fillStyle = moonGradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, size, 0, Math.PI * 2);
  ctx.fill();
  // Add moon craters
  addMoonCraters(ctx, centerX, centerY, size);
  // Add moon surface details
  addMoonSurfaceDetails(ctx, centerX, centerY, size);
  // Add terminator line (shadow edge)
  drawTerminator(ctx, centerX, centerY, size);
  ctx.restore();
}

/**
 * Add realistic moon craters
 */
function addMoonCraters(ctx, centerX, centerY, moonSize) {
  const craters = [
    {
      x: -0.2,
      y: -0.1,
      size: 0.15,
      depth: 0.3,
    },
    {
      x: 0.3,
      y: 0.2,
      size: 0.12,
      depth: 0.4,
    },
    {
      x: -0.4,
      y: 0.3,
      size: 0.18,
      depth: 0.5,
    },
    {
      x: 0.1,
      y: -0.4,
      size: 0.1,
      depth: 0.2,
    },
    {
      x: 0.5,
      y: -0.1,
      size: 0.08,
      depth: 0.3,
    },
    {
      x: -0.3,
      y: 0.5,
      size: 0.14,
      depth: 0.4,
    },
    {
      x: 0.2,
      y: 0.4,
      size: 0.09,
      depth: 0.25,
    },
    {
      x: -0.5,
      y: -0.2,
      size: 0.11,
      depth: 0.35,
    },
  ];
  craters.forEach((crater) => {
    const x = centerX + crater.x * moonSize;
    const y = centerY + crater.y * moonSize;
    const size = crater.size * moonSize;
    // Crater shadow
    const craterGradient = ctx.createRadialGradient(x - size * 0.2, y - size * 0.2, 0, x, y, size);
    craterGradient.addColorStop(0, `rgba(120, 120, 120, ${0.3 + crater.depth * 0.3})`);
    craterGradient.addColorStop(1, `rgba(80, 80, 80, ${0.1 + crater.depth * 0.2})`);
    ctx.fillStyle = craterGradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Crater rim highlight
    ctx.strokeStyle = `rgba(200, 200, 200, ${0.2 + crater.depth * 0.2})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.stroke();
  });
}

/**
 * Add moon surface details and mountains
 */
function addMoonSurfaceDetails(ctx, centerX, centerY, moonSize) {
  ctx.save();
  // Surface texture with noise
  for (let i = 0; i < 50; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.random() * moonSize * 0.8;
    const x = centerX + Math.cos(angle) * distance;
    const y = centerY + Math.sin(angle) * distance;
    const size = 1 + Math.random() * 3;
    const brightness = 140 + Math.random() * 60;
    const alpha = 0.3 + Math.random() * 0.4;
    ctx.fillStyle = `rgba(${brightness}, ${brightness}, ${brightness}, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  // Mountain ranges
  const mountains = [
    {
      startAngle: 0.2,
      endAngle: 0.8,
      height: 0.1,
    },
    {
      startAngle: 1.2,
      endAngle: 1.8,
      height: 0.08,
    },
    {
      startAngle: 2.5,
      endAngle: 3.2,
      height: 0.12,
    },
  ];
  mountains.forEach((mountain) => {
    ctx.strokeStyle = `rgba(180, 180, 180, 0.6)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let angle = mountain.startAngle; angle <= mountain.endAngle; angle += 0.1) {
      const variation = Math.sin(angle * 10) * mountain.height * moonSize;
      const x = centerX + Math.cos(angle) * (moonSize + variation);
      const y = centerY + Math.sin(angle) * (moonSize + variation);
      if (angle === mountain.startAngle) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  });
  ctx.restore();
}

/**
 * Draw terminator line (shadow edge)
 */
function drawTerminator(ctx, centerX, centerY, moonSize) {
  ctx.save();
  const terminatorGradient = ctx.createLinearGradient(
    centerX - moonSize,
    centerY,
    centerX + moonSize * 0.3,
    centerY,
  );
  terminatorGradient.addColorStop(0, 'rgba(60, 60, 80, 0.8)');
  terminatorGradient.addColorStop(0.5, 'rgba(100, 100, 120, 0.3)');
  terminatorGradient.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = terminatorGradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, moonSize, Math.PI * 0.5, Math.PI * 1.5);
  ctx.fill();
  ctx.restore();
}

/**
 * Add moon glow and atmospheric effects
 */
function addMoonGlow(ctx, centerX, centerY, moonSize) {
  ctx.save();
  // Outer glow
  const outerGlow = ctx.createRadialGradient(
    centerX,
    centerY,
    moonSize * 0.8,
    centerX,
    centerY,
    moonSize * 2.5,
  );
  outerGlow.addColorStop(0, 'rgba(180, 180, 220, 0.2)');
  outerGlow.addColorStop(0.5, 'rgba(140, 140, 200, 0.1)');
  outerGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = outerGlow;
  ctx.globalCompositeOperation = 'screen';
  ctx.beginPath();
  ctx.arc(centerX, centerY, moonSize * 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Add lens flare effects
 */
function addLensFlare(ctx, moonX, moonY, moonSize) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.3;
  // Main flare
  const flareGradient = ctx.createRadialGradient(
    moonX - moonSize * 0.5,
    moonY - moonSize * 0.5,
    0,
    moonX,
    moonY,
    moonSize * 3,
  );
  flareGradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
  flareGradient.addColorStop(0.3, 'rgba(200, 200, 255, 0.4)');
  flareGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = flareGradient;
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonSize * 3, 0, Math.PI * 2);
  ctx.fill();
  // Secondary flares
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    const distance = moonSize * 1.5;
    const x = moonX + Math.cos(angle) * distance;
    const y = moonY + Math.sin(angle) * distance;
    const size = moonSize * (0.3 + Math.random() * 0.3);
    const smallFlare = ctx.createRadialGradient(x, y, 0, x, y, size);
    smallFlare.addColorStop(0, 'rgba(255, 255, 255, 0.6)');
    smallFlare.addColorStop(1, 'transparent');
    ctx.fillStyle = smallFlare;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw cosmic text with moon-inspired colors
 */
function drawCosmicText(ctx, text, width, height) {
  const centerX = width * 0.35;
  const centerY = height * 0.6;
  ctx.save();
  // Text glow effect
  ctx.shadowColor = 'rgba(180, 180, 220, 0.8)';
  ctx.shadowBlur = 30;
  // Main text with silver-moon gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 100,
    centerY - 50,
    centerX + 100,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#ffffff');
  textGradient.addColorStop(0.3, '#e8e8ff');
  textGradient.addColorStop(0.7, '#c8c8e0');
  textGradient.addColorStop(1, '#a8a8c0');
  ctx.font = 'bold 72px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Inner glow
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 2;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Add subtle text shadow for depth
  ctx.shadowColor = 'rgba(0, 0, 30, 0.5)';
  ctx.shadowBlur = 15;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillText(text.toUpperCase(), centerX - 2, centerY - 2);
  ctx.restore();
}

/**
 * Add detailed stars to background
 */
function addDetailedStars(ctx, width, height) {
  ctx.save();
  // Different star sizes and brightness
  for (let i = 0; i < 200; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 2.5;
    const brightness = 150 + Math.random() * 105;
    const alpha = 0.5 + Math.random() * 0.5;
    // Star glow
    ctx.fillStyle = `rgba(${brightness}, ${brightness}, 255, ${alpha * 0.3})`;
    ctx.beginPath();
    ctx.arc(x, y, size * 3, 0, Math.PI * 2);
    ctx.fill();
    // Actual star
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Twinkling effect for some stars
    if (Math.random() > 0.7) {
      ctx.fillStyle = `rgba(255, 255, 200, ${alpha * 0.7})`;
      ctx.beginPath();
      ctx.arc(x, y, size * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Add some brighter stars/planets
  const brightStars = [
    {
      x: width * 0.1,
      y: height * 0.2,
      size: 3,
      color: [255, 220, 180],
    },
    {
      x: width * 0.9,
      y: height * 0.1,
      size: 4,
      color: [180, 220, 255],
    },
    {
      x: width * 0.2,
      y: height * 0.9,
      size: 2.5,
      color: [220, 255, 180],
    },
  ];
  brightStars.forEach((star) => {
    const [r, g, b] = star.color;
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.8)`;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
    ctx.fill();
    // Glow
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.3)`;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.size * 4, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add shooting stars
 */
function addShootingStars(ctx, width, height) {
  ctx.save();
  const shootingStars = [
    {
      x: width * 0.8,
      y: height * 0.1,
      length: 80,
      angle: -0.3,
    },
    {
      x: width * 0.6,
      y: height * 0.05,
      length: 60,
      angle: -0.5,
    },
  ];
  shootingStars.forEach((star) => {
    const gradient = ctx.createLinearGradient(
      star.x,
      star.y,
      star.x + Math.cos(star.angle) * star.length,
      star.y + Math.sin(star.angle) * star.length,
    );
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
    gradient.addColorStop(0.5, 'rgba(200, 220, 255, 0.6)');
    gradient.addColorStop(1, 'transparent');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(star.x, star.y);
    ctx.lineTo(
      star.x + Math.cos(star.angle) * star.length,
      star.y + Math.sin(star.angle) * star.length,
    );
    ctx.stroke();
    // Add glow
    ctx.strokeStyle = 'rgba(180, 200, 255, 0.3)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(star.x, star.y);
    ctx.lineTo(
      star.x + Math.cos(star.angle) * star.length,
      star.y + Math.sin(star.angle) * star.length,
    );
    ctx.stroke();
  });
  ctx.restore();
}

/**
 * Add cosmic dust clouds
 */
function addCosmicDust(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.globalCompositeOperation = 'screen';
  const dustClouds = [
    {
      x: width * 0.4,
      y: height * 0.7,
      size: 100,
      color: [100, 100, 200],
    },
    {
      x: width * 0.6,
      y: height * 0.8,
      size: 80,
      color: [200, 100, 200],
    },
    {
      x: width * 0.3,
      y: height * 0.3,
      size: 120,
      color: [100, 200, 200],
    },
  ];
  dustClouds.forEach((cloud) => {
    const [r, g, b] = cloud.color;
    const gradient = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, cloud.size);
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.3)`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cloud.x, cloud.y, cloud.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add nebula background effects
 */
function addNebulaBackground(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.globalCompositeOperation = 'screen';
  const nebulae = [
    {
      x: width * 0.2,
      y: height * 0.4,
      size: 150,
      color: [80, 60, 150],
    },
    // Purple
    {
      x: width * 0.8,
      y: height * 0.6,
      size: 120,
      color: [60, 80, 150],
    },
    // Blue
    {
      x: width * 0.5,
      y: height * 0.2,
      size: 100,
      color: [150, 60, 100],
    },
  ];
  nebulae.forEach((nebula) => {
    const [r, g, b] = nebula.color;
    const gradient = ctx.createRadialGradient(
      nebula.x,
      nebula.y,
      0,
      nebula.x,
      nebula.y,
      nebula.size,
    );
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.4)`);
    gradient.addColorStop(0.7, `rgba(${r}, ${g}, ${b}, 0.2)`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(nebula.x, nebula.y, nebula.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add galaxy cloud effects
 */
function addGalaxyClouds(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.05;
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 50 + Math.random() * 100;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, size);
    gradient.addColorStop(0, 'rgba(100, 100, 150, 0.1)');
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw cosmic border
 */
function drawCosmicBorder(ctx, width, height) {
  ctx.save();
  // Outer glow border
  const borderGradient = ctx.createLinearGradient(0, 0, width, height);
  borderGradient.addColorStop(0, 'rgba(120, 120, 200, 0.6)');
  borderGradient.addColorStop(0.5, 'rgba(180, 180, 220, 0.8)');
  borderGradient.addColorStop(1, 'rgba(120, 120, 200, 0.6)');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 8;
  ctx.shadowColor = 'rgba(150, 150, 255, 0.5)';
  ctx.shadowBlur = 20;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner silver border
  ctx.strokeStyle = 'rgba(200, 200, 255, 0.4)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  ctx.restore();
}

/**
 * Add moon-themed signature
 */
function addMoonSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 100;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.fillStyle = 'rgba(200, 200, 255, 0.8)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(150, 150, 255, 0.5)';
  ctx.shadowBlur = 10;
  ctx.fillText(`by ${moonlogoGetBotName()}`, signatureX, signatureY);
  // Moon phase indicator line
  ctx.strokeStyle = 'rgba(180, 180, 220, 0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(signatureX - ctx.measureText(`by ${moonlogoGetBotName()}`).width, signatureY + 2);
  ctx.lineTo(signatureX, signatureY + 2);
  ctx.stroke();
  ctx.restore();
}

// Helpers for .nel

const neonlogoGetBotName = getBotName;

const neonlogoGetFooter = getFooter;

const neonlogoAddWatermark = addWatermark;

/**
 * Generate vibrant neon glow logo using canvas
 */
async function generateNeonLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create dark background for neon effect
  ctx.fillStyle = '#0a0a2a';
  ctx.fillRect(0, 0, width, height);
  // Add cityscape or grid background for urban feel
  drawNeonBackground(ctx, width, height);
  // Get random neon color
  const neonColor = getRandomNeonColor();
  // Draw multiple glow layers for realistic neon effect
  drawNeonGlow(ctx, text, width, height, neonColor);
  // Add neon tube effect (the actual text)
  drawNeonTube(ctx, text, width, height, neonColor);
  // Add reflection effect
  drawNeonReflection(ctx, text, width, height, neonColor);
  // Add floating particles and light effects
  addNeonParticles(ctx, width, height, neonColor);
  neonlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw urban background for neon effect
 */
function drawNeonBackground(ctx, width, height) {
  // Create grid floor perspective
  ctx.strokeStyle = 'rgba(0, 50, 100, 0.3)';
  ctx.lineWidth = 1;
  // Perspective grid lines
  for (let i = 0; i < width; i += 40) {
    ctx.beginPath();
    ctx.moveTo(i, height);
    ctx.lineTo(width / 2, height / 2);
    ctx.stroke();
  }
  // Add some random "buildings" in background
  ctx.fillStyle = 'rgba(20, 20, 60, 0.8)';
  for (let i = 0; i < 10; i++) {
    const buildingWidth = Math.random() * 60 + 20;
    const buildingHeight = Math.random() * 100 + 50;
    const x = Math.random() * width;
    ctx.fillRect(x, height - buildingHeight, buildingWidth, buildingHeight);
  }
}

/**
 * Draw neon glow layers
 */
function drawNeonGlow(ctx, text, width, height, neonColor) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 80px "Arial"';
  // Multiple glow layers for realistic effect
  const glowLayers = [
    {
      blur: 50,
      alpha: 0.3,
      offset: 0,
    },
    {
      blur: 40,
      alpha: 0.4,
      offset: 0,
    },
    {
      blur: 30,
      alpha: 0.5,
      offset: 0,
    },
    {
      blur: 20,
      alpha: 0.6,
      offset: 0,
    },
    {
      blur: 10,
      alpha: 0.7,
      offset: 0,
    },
  ];
  for (const layer of glowLayers) {
    ctx.shadowColor = neonColor;
    ctx.shadowBlur = layer.blur;
    ctx.fillStyle = `rgba(255, 255, 255, ${layer.alpha})`;
    ctx.fillText(text.toUpperCase(), width / 2, height / 2 + layer.offset);
  }
}

/**
 * Draw the neon tube itself
 */
function drawNeonTube(ctx, text, width, height, neonColor) {
  // Reset shadow for crisp text
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  // Inner glow (the tube)
  ctx.fillStyle = neonColor;
  ctx.font = 'bold 80px "Arial"';
  ctx.fillText(text.toUpperCase(), width / 2, height / 2);
  // Add tube highlights
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.3;
  ctx.strokeText(text.toUpperCase(), width / 2, height / 2 - 1);
  ctx.globalAlpha = 1.0;
}

/**
 * Draw reflection on the "ground"
 */
function drawNeonReflection(ctx, text, width, height, neonColor) {
  ctx.save();
  // Create reflection transformation
  ctx.translate(width / 2, height / 2);
  ctx.scale(1, -0.3);
  ctx.translate(-width / 2, -height / 2);
  // Reflection with gradient fade
  const reflectionGradient = ctx.createLinearGradient(0, height / 2, 0, height);
  reflectionGradient.addColorStop(0, neonColor);
  reflectionGradient.addColorStop(1, 'transparent');
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = reflectionGradient;
  ctx.font = 'bold 80px "Arial"';
  ctx.fillText(text.toUpperCase(), width / 2, height / 2);
  ctx.restore();
}

/**
 * Add floating particles and light effects
 */
function addNeonParticles(ctx, width, height, neonColor) {
  ctx.globalAlpha = 0.7;
  // Add light particles
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 3 + 1;
    const alpha = Math.random() * 0.5 + 0.3;
    ctx.fillStyle = neonColor;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  // Add lens flare effects
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = '#FFFFFF';
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 20 + 10;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;
}

/**
 * Get random neon color
 */
function getRandomNeonColor() {
  const neonColors = [
    '#FF00FF',
    // Magenta
    '#00FFFF',
    // Cyan
    '#00FF00',
    // Green
    '#FFFF00',
    // Yellow
    '#FF0000',
    // Red
    '#0000FF',
    // Blue
    '#FF00FF',
    // Pink
    '#00FF00',
    // Lime
    '#FFA500',
    // Orange
    '#8A2BE2',
    // Blue Violet
    '#FF1493',
    // Deep Pink
    '#00CED1',
    // Dark Turquoise
    '#7FFF00',
    // Chartreuse
    '#DC143C',
    // Crimson
    '#40E0D0',
  ];
  return neonColors[Math.floor(Math.random() * neonColors.length)];
}

/**
 * Alternative: Specific neon color logo
 */

/**
 * Cyber neon style with multiple colors
 */

// Helpers for .phl

const phoenixlogoGetBotName = getBotName;

const phoenixlogoGetFooter = getFooter;

const phoenixlogoAddWatermark = addWatermark;

/**
 * Generate magnificent phoenix logo with rebirth effects
 */
async function generatePhoenixLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create mystical sky background
  createPhoenixSky(ctx, width, height);
  // Draw majestic phoenix
  const phoenixX = width * 0.75;
  const phoenixY = height * 0.5;
  drawMajesticPhoenix(ctx, phoenixX, phoenixY);
  // Add phoenix fire aura
  addPhoenixFireAura(ctx, phoenixX, phoenixY);
  // Add flaming wings and tail
  addFlamingWings(ctx, phoenixX, phoenixY);
  addFireTail(ctx, phoenixX, phoenixY);
  // Create rebirth text with fire effects
  drawRebirthText(ctx, text, width, height);
  // Add ashes and rebirth particles
  addAshesParticles(ctx, width, height);
  addRebirthParticles(ctx, width, height);
  // Add fire and ember effects
  addFloatingEmbers(ctx, width, height);
  addFireTrails(ctx, width, height);
  // Add mystical energy effects
  addMysticalEnergy(ctx, width, height);
  phoenixlogoAddNebulaBackground(ctx, width, height);
  // Add border and signature
  drawPhoenixBorder(ctx, width, height);
  addPhoenixSignature(ctx, width, height);
  phoenixlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create mystical sky background for phoenix
 */
function createPhoenixSky(ctx, width, height) {
  // Phoenix sky gradient (sunset colors)
  const skyGradient = ctx.createLinearGradient(0, 0, 0, height);
  skyGradient.addColorStop(0, '#8B0000');
  // Dark red
  skyGradient.addColorStop(0.2, '#FF4500');
  // Orange red
  skyGradient.addColorStop(0.4, '#FF8C00');
  // Dark orange
  skyGradient.addColorStop(0.6, '#FFD700');
  // Gold
  skyGradient.addColorStop(0.8, '#FF6347');
  // Tomato
  skyGradient.addColorStop(1, '#DC143C');
  // Crimson

  ctx.fillStyle = skyGradient;
  ctx.fillRect(0, 0, width, height);
  // Add fire clouds
  addFireClouds(ctx, width, height);
}

/**
 * Add fire-like cloud formations
 */
function addFireClouds(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.4;
  ctx.globalCompositeOperation = 'screen';
  const fireClouds = [
    {
      x: width * 0.2,
      y: height * 0.3,
      size: 100,
      color: [255, 100, 0],
    },
    {
      x: width * 0.7,
      y: height * 0.2,
      size: 80,
      color: [255, 150, 0],
    },
    {
      x: width * 0.3,
      y: height * 0.7,
      size: 120,
      color: [255, 200, 0],
    },
    {
      x: width * 0.8,
      y: height * 0.6,
      size: 90,
      color: [255, 100, 50],
    },
  ];
  fireClouds.forEach((cloud) => {
    const [r, g, b] = cloud.color;
    const gradient = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, cloud.size);
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.7)`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cloud.x, cloud.y, cloud.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw majestic phoenix bird
 */
function drawMajesticPhoenix(ctx, centerX, centerY) {
  ctx.save();
  // Phoenix body glow
  const bodyGlow = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, 60);
  bodyGlow.addColorStop(0, 'rgba(255, 255, 200, 0.9)');
  bodyGlow.addColorStop(0.5, 'rgba(255, 200, 100, 0.6)');
  bodyGlow.addColorStop(1, 'rgba(255, 150, 50, 0.3)');
  ctx.fillStyle = bodyGlow;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 60, 0, Math.PI * 2);
  ctx.fill();
  // Phoenix body
  const bodyGradient = ctx.createRadialGradient(
    centerX - 10,
    centerY - 10,
    0,
    centerX,
    centerY,
    25,
  );
  bodyGradient.addColorStop(0, '#FFFF00');
  // Bright yellow
  bodyGradient.addColorStop(0.3, '#FFD700');
  // Gold
  bodyGradient.addColorStop(0.7, '#FF8C00');
  // Dark orange
  bodyGradient.addColorStop(1, '#FF4500');
  // Orange red

  ctx.fillStyle = bodyGradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 25, 0, Math.PI * 2);
  ctx.fill();
  // Phoenix head and neck
  drawPhoenixHead(ctx, centerX, centerY);
  // Phoenix legs
  drawPhoenixLegs(ctx, centerX, centerY);
  ctx.restore();
}

/**
 * Draw phoenix head with crown-like features
 */
function drawPhoenixHead(ctx, centerX, centerY) {
  // Phoenix neck
  const neckGradient = ctx.createLinearGradient(centerX, centerY - 15, centerX + 35, centerY - 40);
  neckGradient.addColorStop(0, '#FFD700');
  neckGradient.addColorStop(1, '#FF8C00');
  ctx.strokeStyle = neckGradient;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(centerX, centerY - 15);
  ctx.lineTo(centerX + 35, centerY - 40);
  ctx.stroke();
  // Phoenix head
  ctx.fillStyle = '#FF8C00';
  ctx.beginPath();
  ctx.arc(centerX + 40, centerY - 45, 12, 0, Math.PI * 2);
  ctx.fill();
  // Phoenix crown feathers
  const crownColors = ['#FFFF00', '#FFD700', '#FF8C00'];
  crownColors.forEach((color, index) => {
    const angle = -0.5 + index * 0.5;
    const length = 15 + index * 5;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4 - index;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(centerX + 40, centerY - 45);
    ctx.lineTo(centerX + 40 + Math.cos(angle) * length, centerY - 45 + Math.sin(angle) * length);
    ctx.stroke();
  });
  // Phoenix eye
  ctx.fillStyle = '#FF4500';
  ctx.beginPath();
  ctx.arc(centerX + 45, centerY - 47, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFF00';
  ctx.beginPath();
  ctx.arc(centerX + 46, centerY - 48, 1, 0, Math.PI * 2);
  ctx.fill();
  // Phoenix beak
  ctx.strokeStyle = '#FF6347';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(centerX + 48, centerY - 43);
  ctx.lineTo(centerX + 55, centerY - 45);
  ctx.stroke();
}

/**
 * Draw phoenix legs
 */
function drawPhoenixLegs(ctx, centerX, centerY) {
  ctx.strokeStyle = '#FF8C00';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  // Front leg
  ctx.beginPath();
  ctx.moveTo(centerX + 5, centerY + 20);
  ctx.lineTo(centerX + 10, centerY + 35);
  ctx.stroke();
  // Back leg
  ctx.beginPath();
  ctx.moveTo(centerX - 5, centerY + 25);
  ctx.lineTo(centerX - 8, centerY + 40);
  ctx.stroke();
  // Talons
  ctx.strokeStyle = '#FF6347';
  ctx.lineWidth = 2;
  const legPositions = [
    {
      x: centerX + 10,
      y: centerY + 35,
    },
    {
      x: centerX - 8,
      y: centerY + 40,
    },
  ];
  legPositions.forEach((leg) => {
    for (let i = 0; i < 3; i++) {
      const angle = -0.3 + i * 0.3;
      const talonLength = 8;
      ctx.beginPath();
      ctx.moveTo(leg.x, leg.y);
      ctx.lineTo(leg.x + Math.cos(angle) * talonLength, leg.y + Math.sin(angle) * talonLength);
      ctx.stroke();
    }
  });
}

/**
 * Add phoenix fire aura
 */
function addPhoenixFireAura(ctx, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Multiple aura layers
  const auraLayers = [
    {
      size: 120,
      alpha: 0.4,
      color: [255, 255, 200],
    },
    {
      size: 90,
      alpha: 0.6,
      color: [255, 200, 100],
    },
    {
      size: 60,
      alpha: 0.8,
      color: [255, 150, 50],
    },
  ];
  auraLayers.forEach((layer) => {
    const [r, g, b] = layer.color;
    const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, layer.size);
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${layer.alpha})`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(centerX, centerY, layer.size, 0, Math.PI * 2);
    ctx.fill();
  });
  // Phoenix energy pulses
  for (let i = 0; i < 3; i++) {
    const pulseSize = 150 + i * 30;
    const pulseAlpha = 0.2 - i * 0.05;
    ctx.strokeStyle = `rgba(255, 200, 100, ${pulseAlpha})`;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(centerX, centerY, pulseSize, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add flaming wings to phoenix
 */
function addFlamingWings(ctx, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.8;
  // Left wing
  const leftWingGradient = ctx.createLinearGradient(
    centerX - 20,
    centerY - 10,
    centerX - 80,
    centerY - 50,
  );
  leftWingGradient.addColorStop(0, '#FFFF00');
  leftWingGradient.addColorStop(0.3, '#FFD700');
  leftWingGradient.addColorStop(0.7, '#FF8C00');
  leftWingGradient.addColorStop(1, '#FF4500');
  ctx.fillStyle = leftWingGradient;
  ctx.beginPath();
  ctx.moveTo(centerX - 20, centerY - 10);
  ctx.bezierCurveTo(
    centerX - 40,
    centerY - 60,
    centerX - 70,
    centerY - 30,
    centerX - 80,
    centerY - 10,
  );
  ctx.bezierCurveTo(
    centerX - 70,
    centerY + 10,
    centerX - 40,
    centerY - 5,
    centerX - 20,
    centerY - 10,
  );
  ctx.closePath();
  ctx.fill();
  // Right wing
  const rightWingGradient = ctx.createLinearGradient(
    centerX + 20,
    centerY - 10,
    centerX + 80,
    centerY - 50,
  );
  rightWingGradient.addColorStop(0, '#FFFF00');
  rightWingGradient.addColorStop(0.3, '#FFD700');
  rightWingGradient.addColorStop(0.7, '#FF8C00');
  rightWingGradient.addColorStop(1, '#FF4500');
  ctx.fillStyle = rightWingGradient;
  ctx.beginPath();
  ctx.moveTo(centerX + 20, centerY - 10);
  ctx.bezierCurveTo(
    centerX + 40,
    centerY - 60,
    centerX + 70,
    centerY - 30,
    centerX + 80,
    centerY - 10,
  );
  ctx.bezierCurveTo(
    centerX + 70,
    centerY + 10,
    centerX + 40,
    centerY - 5,
    centerX + 20,
    centerY - 10,
  );
  ctx.closePath();
  ctx.fill();
  // Wing flame details
  addWingFlames(ctx, centerX, centerY);
  ctx.restore();
}

/**
 * Add flame details to wings
 */
function addWingFlames(ctx, centerX, centerY) {
  ctx.strokeStyle = 'rgba(255, 255, 200, 0.8)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  // Left wing flames
  const leftFlamePoints = [
    {
      start: {
        x: centerX - 30,
        y: centerY - 25,
      },
      end: {
        x: centerX - 50,
        y: centerY - 45,
      },
    },
    {
      start: {
        x: centerX - 40,
        y: centerY - 15,
      },
      end: {
        x: centerX - 65,
        y: centerY - 25,
      },
    },
    {
      start: {
        x: centerX - 50,
        y: centerY - 5,
      },
      end: {
        x: centerX - 75,
        y: centerY - 10,
      },
    },
  ];
  leftFlamePoints.forEach((flame) => {
    ctx.beginPath();
    ctx.moveTo(flame.start.x, flame.start.y);
    ctx.lineTo(flame.end.x, flame.end.y);
    ctx.stroke();
  });
  // Right wing flames
  const rightFlamePoints = [
    {
      start: {
        x: centerX + 30,
        y: centerY - 25,
      },
      end: {
        x: centerX + 50,
        y: centerY - 45,
      },
    },
    {
      start: {
        x: centerX + 40,
        y: centerY - 15,
      },
      end: {
        x: centerX + 65,
        y: centerY - 25,
      },
    },
    {
      start: {
        x: centerX + 50,
        y: centerY - 5,
      },
      end: {
        x: centerX + 75,
        y: centerY - 10,
      },
    },
  ];
  rightFlamePoints.forEach((flame) => {
    ctx.beginPath();
    ctx.moveTo(flame.start.x, flame.start.y);
    ctx.lineTo(flame.end.x, flame.end.y);
    ctx.stroke();
  });
}

/**
 * Add fire tail to phoenix
 */
function addFireTail(ctx, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.9;
  const tailGradient = ctx.createLinearGradient(
    centerX - 20,
    centerY + 15,
    centerX - 120,
    centerY + 5,
  );
  tailGradient.addColorStop(0, '#FFFF00');
  tailGradient.addColorStop(0.2, '#FFD700');
  tailGradient.addColorStop(0.5, '#FF8C00');
  tailGradient.addColorStop(0.8, '#FF4500');
  tailGradient.addColorStop(1, '#DC143C');
  // Main tail stream
  ctx.strokeStyle = tailGradient;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(centerX - 20, centerY + 15);
  ctx.bezierCurveTo(
    centerX - 50,
    centerY + 30,
    centerX - 80,
    centerY + 10,
    centerX - 120,
    centerY + 5,
  );
  ctx.stroke();
  // Additional tail streams
  for (let i = 0; i < 4; i++) {
    const variation = (Math.random() - 0.5) * 20;
    const width = 6 + Math.random() * 4;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(centerX - 20, centerY + 15);
    ctx.bezierCurveTo(
      centerX - 45,
      centerY + 25 + variation,
      centerX - 75,
      centerY + 8 + variation,
      centerX - 110,
      centerY + 3 + variation,
    );
    ctx.stroke();
  }
  // Tail glow
  ctx.strokeStyle = 'rgba(255, 200, 100, 0.4)';
  ctx.lineWidth = 25;
  ctx.beginPath();
  ctx.moveTo(centerX - 20, centerY + 15);
  ctx.bezierCurveTo(
    centerX - 50,
    centerY + 30,
    centerX - 80,
    centerY + 10,
    centerX - 120,
    centerY + 5,
  );
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw rebirth text with fire effects
 */
function drawRebirthText(ctx, text, width, height) {
  const centerX = width * 0.35;
  const centerY = height * 0.6;
  ctx.save();
  // Text fire glow
  ctx.shadowColor = 'rgba(255, 100, 0, 0.8)';
  ctx.shadowBlur = 40;
  // Phoenix fire text gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 100,
    centerY - 50,
    centerX + 100,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#FFFF00');
  // Yellow
  textGradient.addColorStop(0.2, '#FFD700');
  // Gold
  textGradient.addColorStop(0.5, '#FF8C00');
  // Orange
  textGradient.addColorStop(0.8, '#FF4500');
  // Red orange
  textGradient.addColorStop(1, '#DC143C');
  // Crimson

  ctx.font = 'bold 70px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Inner text fire
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(255, 255, 200, 0.7)';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Text outline
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 2;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Add flame effects to text
  addTextFlames(ctx, text, centerX, centerY);
  ctx.restore();
}

/**
 * Add flame effects to text characters
 */
function addTextFlames(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 70;
  // Add small flames rising from text
  for (let i = 0; i < 20; i++) {
    const flameX = centerX - textWidth / 2 + Math.random() * textWidth;
    const flameY = centerY + textHeight / 2 - Math.random() * 10;
    const flameHeight = 10 + Math.random() * 20;
    const flameWidth = 2 + Math.random() * 4;
    const flameGradient = ctx.createLinearGradient(flameX, flameY, flameX, flameY - flameHeight);
    flameGradient.addColorStop(0, 'rgba(255, 255, 200, 0.8)');
    flameGradient.addColorStop(0.5, 'rgba(255, 200, 100, 0.6)');
    flameGradient.addColorStop(1, 'rgba(255, 150, 50, 0.3)');
    ctx.strokeStyle = flameGradient;
    ctx.lineWidth = flameWidth;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(flameX, flameY);
    ctx.lineTo(flameX, flameY - flameHeight);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add ashes particles (symbolizing death/rebirth cycle)
 */
function addAshesParticles(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 3;
    const gray = 80 + Math.random() * 40;
    ctx.fillStyle = `rgba(${gray}, ${gray}, ${gray}, 0.7)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Ash particle trail
    const trailLength = 3 + Math.random() * 8;
    const trailAngle = Math.random() * Math.PI * 2;
    ctx.strokeStyle = `rgba(${gray}, ${gray}, ${gray}, 0.4)`;
    ctx.lineWidth = size * 0.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(trailAngle) * trailLength, y + Math.sin(trailAngle) * trailLength);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add rebirth particles (sparks of new life)
 */
function addRebirthParticles(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 4;
    const hue = 30 + Math.random() * 30;
    // Orange-yellow range

    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.8)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Rebirth particle glow
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.3)`;
    ctx.beginPath();
    ctx.arc(x, y, size * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add floating embers
 */
function addFloatingEmbers(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 2;
    const brightness = 0.6 + Math.random() * 0.4;
    // Ember core
    ctx.fillStyle = `rgba(255, 255, 200, ${brightness})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Ember glow
    ctx.fillStyle = `rgba(255, 200, 100, ${brightness * 0.3})`;
    ctx.beginPath();
    ctx.arc(x, y, size * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add fire trails in background
 */
function addFireTrails(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.3;
  for (let i = 0; i < 5; i++) {
    const startX = Math.random() * width;
    const startY = height + 20;
    const endX = startX + (Math.random() - 0.5) * 100;
    const endY = Math.random() * height * 0.3;
    const trailGradient = ctx.createLinearGradient(startX, startY, endX, endY);
    trailGradient.addColorStop(0, 'rgba(255, 255, 200, 0.6)');
    trailGradient.addColorStop(0.5, 'rgba(255, 200, 100, 0.4)');
    trailGradient.addColorStop(1, 'rgba(255, 150, 50, 0.2)');
    ctx.strokeStyle = trailGradient;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add mystical energy effects
 */
function addMysticalEnergy(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.2;
  // Energy orbs
  const energyOrbs = [
    {
      x: width * 0.2,
      y: height * 0.3,
      size: 40,
    },
    {
      x: width * 0.8,
      y: height * 0.7,
      size: 35,
    },
    {
      x: width * 0.4,
      y: height * 0.2,
      size: 45,
    },
  ];
  energyOrbs.forEach((orb) => {
    const gradient = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.size);
    gradient.addColorStop(0, 'rgba(255, 255, 200, 0.6)');
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, orb.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add nebula background effects
 */
function phoenixlogoAddNebulaBackground(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.globalCompositeOperation = 'screen';
  const nebulae = [
    {
      x: width * 0.3,
      y: height * 0.4,
      size: 120,
      color: [255, 100, 0],
    },
    {
      x: width * 0.7,
      y: height * 0.3,
      size: 100,
      color: [255, 150, 50],
    },
    {
      x: width * 0.5,
      y: height * 0.6,
      size: 110,
      color: [255, 200, 100],
    },
  ];
  nebulae.forEach((nebula) => {
    const [r, g, b] = nebula.color;
    const gradient = ctx.createRadialGradient(
      nebula.x,
      nebula.y,
      0,
      nebula.x,
      nebula.y,
      nebula.size,
    );
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.4)`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(nebula.x, nebula.y, nebula.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw phoenix-themed border
 */
function drawPhoenixBorder(ctx, width, height) {
  ctx.save();
  // Phoenix fire border gradient
  const borderGradient = ctx.createLinearGradient(0, 0, width, 0);
  borderGradient.addColorStop(0, '#DC143C');
  // Crimson
  borderGradient.addColorStop(0.2, '#FF4500');
  // Orange red
  borderGradient.addColorStop(0.5, '#FFD700');
  // Gold
  borderGradient.addColorStop(0.8, '#FF4500');
  // Orange red
  borderGradient.addColorStop(1, '#DC143C');
  // Crimson

  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 10;
  ctx.shadowColor = 'rgba(255, 100, 0, 0.8)';
  ctx.shadowBlur = 25;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner fire border
  ctx.strokeStyle = 'rgba(255, 255, 200, 0.6)';
  ctx.lineWidth = 3;
  ctx.shadowBlur = 15;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Add phoenix feather accents at corners
  addPhoenixFeatherAccents(ctx, width, height);
  ctx.restore();
}

/**
 * Add phoenix feather accents at corners
 */
function addPhoenixFeatherAccents(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  const corners = [
    {
      x: 25,
      y: 25,
      angle: -0.8,
    },
    {
      x: width - 25,
      y: 25,
      angle: -2.4,
    },
    {
      x: 25,
      y: height - 25,
      angle: 0.8,
    },
    {
      x: width - 25,
      y: height - 25,
      angle: 2.4,
    },
  ];
  corners.forEach((corner) => {
    // Phoenix feather
    const featherGradient = ctx.createLinearGradient(
      corner.x,
      corner.y,
      corner.x + Math.cos(corner.angle) * 20,
      corner.y + Math.sin(corner.angle) * 20,
    );
    featherGradient.addColorStop(0, '#FFD700');
    featherGradient.addColorStop(1, '#FF4500');
    ctx.strokeStyle = featherGradient;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(corner.x, corner.y);
    ctx.lineTo(corner.x + Math.cos(corner.angle) * 20, corner.y + Math.sin(corner.angle) * 20);
    ctx.stroke();
    // Feather barbs
    for (let i = 0; i < 3; i++) {
      const barbPos = 5 + i * 5;
      const barbAngle = corner.angle + 0.3;
      const barbLength = 8 - i * 2;
      ctx.beginPath();
      ctx.moveTo(
        corner.x + Math.cos(corner.angle) * barbPos,
        corner.y + Math.sin(corner.angle) * barbPos,
      );
      ctx.lineTo(
        corner.x + Math.cos(corner.angle) * barbPos + Math.cos(barbAngle) * barbLength,
        corner.y + Math.sin(corner.angle) * barbPos + Math.sin(barbAngle) * barbLength,
      );
      ctx.stroke();
    }
  });
  ctx.restore();
}

/**
 * Add phoenix-themed signature
 */
function addPhoenixSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 110;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.fillStyle = 'rgba(255, 255, 200, 0.9)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(255, 100, 0, 0.6)';
  ctx.shadowBlur = 10;
  ctx.fillText(`by ${phoenixlogoGetBotName()}`, signatureX, signatureY);
  // Small phoenix feather next to signature
  const featherGradient = ctx.createLinearGradient(
    signatureX + 5,
    signatureY - 8,
    signatureX + 15,
    signatureY - 8,
  );
  featherGradient.addColorStop(0, '#FFD700');
  featherGradient.addColorStop(1, '#FF4500');
  ctx.strokeStyle = featherGradient;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(signatureX + 5, signatureY - 8);
  ctx.lineTo(signatureX + 15, signatureY - 8);
  ctx.stroke();
  // Feather barb
  ctx.beginPath();
  ctx.moveTo(signatureX + 8, signatureY - 8);
  ctx.lineTo(signatureX + 6, signatureY - 12);
  ctx.stroke();
  ctx.restore();
}

// Helpers for .pll

const platinumlogoGetBotName = getBotName;

const platinumlogoGetFooter = getFooter;

const platinumlogoAddWatermark = addWatermark;

/**
 * Generate premium platinum metallic logo
 */
async function generatePlatinumLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create luxurious dark background
  ctx.fillStyle = '#0a0a14';
  ctx.fillRect(0, 0, width, height);
  // Add premium background effects
  drawPlatinumBackground(ctx, width, height);
  // Create realistic platinum gradient (cool white-silver with blue undertones)
  const platinumGradient = ctx.createLinearGradient(0, 100, 0, 300);
  platinumGradient.addColorStop(0, '#F8F8FF');
  // Bright platinum white
  platinumGradient.addColorStop(0.15, '#E8E8F0');
  // Light platinum
  platinumGradient.addColorStop(0.3, '#D0D0E0');
  // Pure platinum
  platinumGradient.addColorStop(0.45, '#B8B8D0');
  // Medium platinum
  platinumGradient.addColorStop(0.6, '#A0A0C0');
  // Cool platinum
  platinumGradient.addColorStop(0.75, '#8888B0');
  // Shadow platinum
  platinumGradient.addColorStop(0.9, '#7070A0');
  // Deep shadow
  platinumGradient.addColorStop(1, '#585890');
  // Dark base

  // Main text with premium 3D effect
  ctx.font = 'bold 86px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Create premium 3D platinum effect
  createPlatinum3DEffect(ctx, text, width, height, platinumGradient);
  // Add platinum-specific highlights and reflections
  addPlatinumHighlights(ctx, text, width, height);
  // Add premium border with platinum sheen
  drawPlatinumBorder(ctx, width, height);
  // Add diamond-like reflections
  platinumlogoAddDiamondReflections(ctx, width, height);
  // Add prestige elements
  addPrestigeElements(ctx, width, height);
  platinumlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw premium platinum background
 */
function drawPlatinumBackground(ctx, width, height) {
  // Create deep blue-black radial gradient
  const radialGradient = ctx.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 1.5,
  );
  radialGradient.addColorStop(0, '#1a1a2e');
  radialGradient.addColorStop(0.4, '#0f0f23');
  radialGradient.addColorStop(0.8, '#050514');
  radialGradient.addColorStop(1, '#000005');
  ctx.fillStyle = radialGradient;
  ctx.fillRect(0, 0, width, height);
  // Add subtle geometric pattern
  ctx.strokeStyle = 'rgba(100, 100, 150, 0.1)';
  ctx.lineWidth = 1;
  // Diamond grid pattern
  const gridSize = 40;
  for (let x = 0; x < width; x += gridSize) {
    for (let y = 0; y < height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + gridSize, y);
      ctx.lineTo(x + gridSize, y + gridSize);
      ctx.lineTo(x, y + gridSize);
      ctx.closePath();
      ctx.stroke();
    }
  }
  // Add corner prestige markers
  drawPrestigeCorners(ctx, width, height);
}

/**
 * Create premium 3D platinum effect
 */
function createPlatinum3DEffect(ctx, text, width, height, platinumGradient) {
  const centerX = width / 2;
  const centerY = height / 2;
  const depth = 10;
  // Deep shadow layers for premium 3D effect
  for (let i = depth; i > 0; i--) {
    const offset = i * 1.2;
    const alpha = 0.08 + (i / depth) * 0.25;
    const blueTint = 150 - i * 10;
    ctx.fillStyle = `rgba(0, 0, ${blueTint}, ${alpha})`;
    ctx.fillText(text.toUpperCase(), centerX + offset, centerY + offset);
  }
  // Main platinum text with inner glow
  ctx.shadowColor = 'rgba(100, 100, 255, 0.3)';
  ctx.shadowBlur = 15;
  ctx.fillStyle = platinumGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  // Platinum edge bevel
  ctx.strokeStyle = 'rgba(200, 200, 255, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
}

/**
 * Add platinum-specific highlights (cool blue-white reflections)
 */
function addPlatinumHighlights(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  // Primary highlight (cool blue-white)
  const primaryHighlight = ctx.createLinearGradient(
    centerX - 250,
    centerY - 60,
    centerX + 250,
    centerY - 10,
  );
  primaryHighlight.addColorStop(0, 'rgba(240, 240, 255, 0.9)');
  primaryHighlight.addColorStop(0.3, 'rgba(220, 220, 255, 0.6)');
  primaryHighlight.addColorStop(0.6, 'rgba(200, 200, 255, 0.3)');
  primaryHighlight.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = primaryHighlight;
  ctx.font = 'bold 86px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY - 3);
  // Secondary highlight (specular spots)
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.globalAlpha = 0.4;
  // Add specular highlights on character curves
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  const highlightPositions = [
    {
      x: -0.4,
      y: -0.3,
    },
    {
      x: -0.2,
      y: -0.4,
    },
    {
      x: 0,
      y: -0.35,
    },
    {
      x: 0.2,
      y: -0.4,
    },
    {
      x: 0.4,
      y: -0.3,
    },
  ];
  highlightPositions.forEach((pos) => {
    const x = centerX + (pos.x * textWidth) / 2;
    const y = centerY + pos.y * 40;
    const size = 4 + Math.random() * 3;
    // Create bloom effect for highlights
    ctx.shadowColor = 'rgba(200, 200, 255, 0.6)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw premium platinum border
 */
function drawPlatinumBorder(ctx, width, height) {
  // Outer border with platinum gradient
  const outerBorder = ctx.createLinearGradient(0, 0, width, height);
  outerBorder.addColorStop(0, '#E8E8FF');
  outerBorder.addColorStop(0.25, '#C0C0E0');
  outerBorder.addColorStop(0.5, '#A0A0C0');
  outerBorder.addColorStop(0.75, '#C0C0E0');
  outerBorder.addColorStop(1, '#E8E8FF');
  ctx.strokeStyle = outerBorder;
  ctx.lineWidth = 8;
  ctx.shadowColor = 'rgba(100, 100, 200, 0.5)';
  ctx.shadowBlur = 20;
  ctx.strokeRect(15, 15, width - 30, height - 30);
  // Middle border (thin platinum line)
  ctx.strokeStyle = 'rgba(200, 200, 255, 0.6)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(25, 25, width - 50, height - 50);
  // Inner border (prestige line)
  ctx.strokeStyle = 'rgba(150, 150, 255, 0.3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(35, 35, width - 70, height - 70);
}

/**
 * Add diamond-like reflections
 */
function platinumlogoAddDiamondReflections(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  // Diamond reflection particles
  const reflectionCount = 12;
  for (let i = 0; i < reflectionCount; i++) {
    const x = 50 + Math.random() * (width - 100);
    const y = 50 + Math.random() * (height - 100);
    const size = 2 + Math.random() * 4;
    // Diamond shape (rhombus)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size, y);
    ctx.closePath();
    ctx.fill();
    // Add sparkle effect
    ctx.shadowColor = 'rgba(200, 200, 255, 0.8)';
    ctx.shadowBlur = 5;
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add prestige corner elements
 */
function drawPrestigeCorners(ctx, width, height) {
  ctx.strokeStyle = 'rgba(150, 150, 255, 0.4)';
  ctx.lineWidth = 3;
  const cornerSize = 30;
  const cornerStyle = 8;
  // Top-left prestige corner
  ctx.beginPath();
  ctx.moveTo(20, 20 + cornerSize);
  ctx.lineTo(20, 20 + cornerStyle);
  ctx.moveTo(20, 20);
  ctx.lineTo(20 + cornerStyle, 20);
  ctx.moveTo(20 + cornerSize - cornerStyle, 20);
  ctx.lineTo(20 + cornerSize, 20);
  ctx.moveTo(20 + cornerSize, 20);
  ctx.lineTo(20 + cornerSize, 20 + cornerStyle);
  ctx.stroke();
  // Repeat for other corners with variations
  // Top-right
  ctx.beginPath();
  ctx.moveTo(width - 20, 20 + cornerSize);
  ctx.lineTo(width - 20, 20 + cornerStyle);
  ctx.moveTo(width - 20, 20);
  ctx.lineTo(width - 20 - cornerStyle, 20);
  ctx.moveTo(width - 20 - cornerSize + cornerStyle, 20);
  ctx.lineTo(width - 20 - cornerSize, 20);
  ctx.moveTo(width - 20 - cornerSize, 20);
  ctx.lineTo(width - 20 - cornerSize, 20 + cornerStyle);
  ctx.stroke();
  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(20, height - 20 - cornerSize);
  ctx.lineTo(20, height - 20 - cornerStyle);
  ctx.moveTo(20, height - 20);
  ctx.lineTo(20 + cornerStyle, height - 20);
  ctx.moveTo(20 + cornerSize - cornerStyle, height - 20);
  ctx.lineTo(20 + cornerSize, height - 20);
  ctx.moveTo(20 + cornerSize, height - 20);
  ctx.lineTo(20 + cornerSize, height - 20 - cornerStyle);
  ctx.stroke();
  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(width - 20, height - 20 - cornerSize);
  ctx.lineTo(width - 20, height - 20 - cornerStyle);
  ctx.moveTo(width - 20, height - 20);
  ctx.lineTo(width - 20 - cornerStyle, height - 20);
  ctx.moveTo(width - 20 - cornerSize + cornerStyle, height - 20);
  ctx.lineTo(width - 20 - cornerSize, height - 20);
  ctx.moveTo(width - 20 - cornerSize, height - 20);
  ctx.lineTo(width - 20 - cornerSize, height - 20 - cornerStyle);
  ctx.stroke();
}

/**
 * Add additional prestige elements
 */
function addPrestigeElements(ctx, width, height) {
  // Add subtle prestige glow in corners
  ctx.fillStyle = 'rgba(100, 100, 200, 0.1)';
  ctx.beginPath();
  ctx.arc(50, 50, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(width - 50, 50, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(50, height - 50, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(width - 50, height - 50, 30, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Alternative: Simple platinum logo
 */

// Helpers for .ral

const rainbowlogoGetBotName = getBotName;

const rainbowlogoGetFooter = getFooter;

const rainbowlogoAddWatermark = addWatermark;

/**
 * Generate vibrant rainbow logo with spectrum effects
 */
async function generateRainbowLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create colorful background
  createRainbowBackground(ctx, width, height);
  // Add rainbow arcs
  drawRainbowArcs(ctx, width, height);
  // Create rainbow text with spectrum effects
  drawRainbowText(ctx, text, width, height);
  // Add color particles and sparkles
  addColorParticles(ctx, width, height);
  addSparkles(ctx, width, height);
  // Add color bursts and waves
  addColorBursts(ctx, width, height);
  addColorWaves(ctx, width, height);
  // Add prism effects
  addPrismEffects(ctx, width, height);
  // Add border and signature
  drawRainbowBorder(ctx, width, height);
  addRainbowSignature(ctx, width, height);
  rainbowlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create vibrant rainbow background
 */
function createRainbowBackground(ctx, width, height) {
  // Colorful gradient background
  const backgroundGradient = ctx.createLinearGradient(0, 0, width, height);
  backgroundGradient.addColorStop(0, '#ff0080');
  // Magenta
  backgroundGradient.addColorStop(0.2, '#ff00ff');
  // Pink
  backgroundGradient.addColorStop(0.4, '#8000ff');
  // Purple
  backgroundGradient.addColorStop(0.6, '#0080ff');
  // Blue
  backgroundGradient.addColorStop(0.8, '#00ff80');
  // Green
  backgroundGradient.addColorStop(1, '#ffff00');
  // Yellow

  ctx.fillStyle = backgroundGradient;
  ctx.fillRect(0, 0, width, height);
  // Add soft color clouds
  addColorClouds(ctx, width, height);
}

/**
 * Add soft color cloud effects
 */
function addColorClouds(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  ctx.globalCompositeOperation = 'screen';
  const colorClouds = [
    {
      x: width * 0.2,
      y: height * 0.3,
      size: 120,
      color: [255, 0, 128],
    },
    // Pink
    {
      x: width * 0.7,
      y: height * 0.2,
      size: 100,
      color: [128, 0, 255],
    },
    // Purple
    {
      x: width * 0.3,
      y: height * 0.7,
      size: 110,
      color: [0, 128, 255],
    },
    // Blue
    {
      x: width * 0.8,
      y: height * 0.6,
      size: 90,
      color: [0, 255, 128],
    },
    // Green
    {
      x: width * 0.5,
      y: height * 0.4,
      size: 130,
      color: [255, 255, 0],
    },
  ];
  colorClouds.forEach((cloud) => {
    const [r, g, b] = cloud.color;
    const gradient = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, cloud.size);
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.6)`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cloud.x, cloud.y, cloud.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw rainbow arcs in background
 */
function drawRainbowArcs(ctx, width, height) {
  const centerX = width / 2;
  const centerY = height * 0.6;
  const maxRadius = Math.min(width, height) * 0.8;
  ctx.save();
  ctx.globalAlpha = 0.7;
  // Rainbow colors in order
  const rainbowColors = [
    '#ff0000',
    // Red
    '#ff7f00',
    // Orange
    '#ffff00',
    // Yellow
    '#00ff00',
    // Green
    '#0000ff',
    // Blue
    '#4b0082',
    // Indigo
    '#8b00ff',
  ];
  // Draw concentric rainbow arcs
  rainbowColors.forEach((color, index) => {
    const radius = maxRadius - index * 25;
    const startAngle = Math.PI * 0.1;
    const endAngle = Math.PI * 0.9;
    ctx.strokeStyle = color;
    ctx.lineWidth = 20;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, startAngle, endAngle);
    ctx.stroke();
  });
  // Add rainbow glow
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 30;
  rainbowColors.forEach((color, index) => {
    const radius = maxRadius - index * 25;
    const startAngle = Math.PI * 0.1;
    const endAngle = Math.PI * 0.9;
    ctx.strokeStyle = color;
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, startAngle, endAngle);
    ctx.stroke();
  });
  ctx.restore();
}

/**
 * Draw rainbow text with spectrum effects
 */
function drawRainbowText(ctx, text, width, height) {
  const centerX = width * 0.5;
  const centerY = height * 0.5;
  ctx.save();
  // Text shadow for depth
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetX = 5;
  ctx.shadowOffsetY = 5;
  // Main rainbow text gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 150,
    centerY - 50,
    centerX + 150,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#ff0000');
  // Red
  textGradient.addColorStop(0.16, '#ff7f00');
  // Orange
  textGradient.addColorStop(0.33, '#ffff00');
  // Yellow
  textGradient.addColorStop(0.5, '#00ff00');
  // Green
  textGradient.addColorStop(0.66, '#0000ff');
  // Blue
  textGradient.addColorStop(0.83, '#4b0082');
  // Indigo
  textGradient.addColorStop(1, '#8b00ff');
  // Violet

  ctx.font = 'bold 72px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Remove shadow for outline
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  // White outline for contrast
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 3;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Inner glow effect
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.lineWidth = 1;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Add individual character color effects
  addCharacterColorEffects(ctx, text, centerX, centerY);
  ctx.restore();
}

/**
 * Add individual color effects to each character
 */
function addCharacterColorEffects(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const charWidth = textWidth / text.length;
  // Add color highlights to each character
  for (let i = 0; i < text.length; i++) {
    const charX = centerX - textWidth / 2 + (i + 0.5) * charWidth;
    const hue = ((i * 360) / text.length) % 360;
    // Character glow
    const charGradient = ctx.createRadialGradient(charX, centerY, 0, charX, centerY, 40);
    charGradient.addColorStop(0, `hsla(${hue}, 100%, 70%, 0.6)`);
    charGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = charGradient;
    ctx.beginPath();
    ctx.arc(charX, centerY, 40, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add colorful particles floating around
 */
function addColorParticles(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Large color orbs
  for (let i = 0; i < 25; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 8 + Math.random() * 20;
    const hue = Math.random() * 360;
    const saturation = 80 + Math.random() * 20;
    const particleGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
    particleGradient.addColorStop(0, `hsla(${hue}, ${saturation}%, 70%, 0.8)`);
    particleGradient.addColorStop(1, `hsla(${hue}, ${saturation}%, 50%, 0.3)`);
    ctx.fillStyle = particleGradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Particle core
    ctx.fillStyle = `hsla(${hue}, 100%, 90%, 0.9)`;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Medium particles
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 3 + Math.random() * 10;
    const hue = Math.random() * 360;
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.7)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  // Small spark particles
  for (let i = 0; i < 100; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 4;
    const hue = Math.random() * 360;
    ctx.fillStyle = `hsla(${hue}, 100%, 80%, 0.9)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add sparkling effects
 */
function addSparkles(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 3;
    const hue = Math.random() * 360;
    const rotation = Math.random() * Math.PI * 2;
    // Draw star-shaped sparkle
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.fillStyle = `hsla(${hue}, 100%, 80%, 0.9)`;
    ctx.beginPath();
    // 5-pointed star
    for (let j = 0; j < 5; j++) {
      const angle = (j * Math.PI * 2) / 5;
      const spike = size * 2;
      const indent = size;
      ctx.lineTo(Math.cos(angle) * spike, Math.sin(angle) * spike);
      ctx.lineTo(Math.cos(angle + Math.PI / 5) * indent, Math.sin(angle + Math.PI / 5) * indent);
    }
    ctx.closePath();
    ctx.fill();
    // Sparkle glow
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.4)`;
    ctx.beginPath();
    ctx.arc(0, 0, size * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Add color burst effects
 */
function addColorBursts(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.4;
  const bursts = [
    {
      x: width * 0.3,
      y: height * 0.3,
    },
    {
      x: width * 0.7,
      y: height * 0.7,
    },
    {
      x: width * 0.2,
      y: height * 0.7,
    },
    {
      x: width * 0.8,
      y: height * 0.3,
    },
  ];
  bursts.forEach((burst, burstIndex) => {
    const baseHue = (burstIndex * 90) % 360;
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const length = 80 + Math.random() * 70;
      const hue = (baseHue + i * 30) % 360;
      const gradient = ctx.createLinearGradient(
        burst.x,
        burst.y,
        burst.x + Math.cos(angle) * length,
        burst.y + Math.sin(angle) * length,
      );
      gradient.addColorStop(0, `hsla(${hue}, 100%, 70%, 0.8)`);
      gradient.addColorStop(0.7, `hsla(${hue}, 100%, 50%, 0.4)`);
      gradient.addColorStop(1, 'transparent');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(burst.x, burst.y);
      ctx.lineTo(burst.x + Math.cos(angle) * length, burst.y + Math.sin(angle) * length);
      ctx.stroke();
    }
  });
  ctx.restore();
}

/**
 * Add color wave effects
 */
function addColorWaves(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.3;
  // Multiple wave layers
  for (let wave = 0; wave < 4; wave++) {
    const waveY = height * 0.2 + wave * 40;
    const amplitude = 15 + wave * 5;
    const frequency = 0.02 + wave * 0.01;
    ctx.beginPath();
    for (let x = 0; x <= width; x += 2) {
      const y = waveY + Math.sin(x * frequency + wave) * amplitude;
      const hue = ((x / width) * 360 + wave * 90) % 360;
      if (x === 0) {
        ctx.moveTo(x, y);
      } else {
        // Change color along the wave
        ctx.strokeStyle = `hsla(${hue}, 100%, 70%, 0.6)`;
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y);
      }
    }
  }
  ctx.restore();
}

/**
 * Add prism light refraction effects
 */
function addPrismEffects(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.2;
  // Prism light beams
  const prismX = width * 0.5;
  const prismY = height * 0.5;
  const lightBeams = [
    {
      angle: -0.3,
      hue: 0,
      length: 200,
    },
    // Red
    {
      angle: -0.1,
      hue: 60,
      length: 180,
    },
    // Orange
    {
      angle: 0.1,
      hue: 120,
      length: 160,
    },
    // Green
    {
      angle: 0.3,
      hue: 240,
      length: 140,
    },
  ];
  lightBeams.forEach((beam) => {
    const gradient = ctx.createLinearGradient(
      prismX,
      prismY,
      prismX + Math.cos(beam.angle) * beam.length,
      prismY + Math.sin(beam.angle) * beam.length,
    );
    gradient.addColorStop(0, `hsla(${beam.hue}, 100%, 70%, 0.6)`);
    gradient.addColorStop(0.7, `hsla(${beam.hue}, 100%, 50%, 0.3)`);
    gradient.addColorStop(1, 'transparent');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(prismX, prismY);
    ctx.lineTo(
      prismX + Math.cos(beam.angle) * beam.length,
      prismY + Math.sin(beam.angle) * beam.length,
    );
    ctx.stroke();
    // Beam glow
    ctx.strokeStyle = `hsla(${beam.hue}, 100%, 70%, 0.3)`;
    ctx.lineWidth = 25;
    ctx.beginPath();
    ctx.moveTo(prismX, prismY);
    ctx.lineTo(
      prismX + Math.cos(beam.angle) * beam.length,
      prismY + Math.sin(beam.angle) * beam.length,
    );
    ctx.stroke();
  });
  // Prism center glow
  const prismGlow = ctx.createRadialGradient(prismX, prismY, 0, prismX, prismY, 60);
  prismGlow.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
  prismGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = prismGlow;
  ctx.beginPath();
  ctx.arc(prismX, prismY, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw rainbow-themed border
 */
function drawRainbowBorder(ctx, width, height) {
  ctx.save();
  // Rainbow border gradient
  const borderGradient = ctx.createLinearGradient(0, 0, width, 0);
  borderGradient.addColorStop(0, '#ff0000');
  // Red
  borderGradient.addColorStop(0.16, '#ff7f00');
  // Orange
  borderGradient.addColorStop(0.33, '#ffff00');
  // Yellow
  borderGradient.addColorStop(0.5, '#00ff00');
  // Green
  borderGradient.addColorStop(0.66, '#0000ff');
  // Blue
  borderGradient.addColorStop(0.83, '#4b0082');
  // Indigo
  borderGradient.addColorStop(1, '#8b00ff');
  // Violet

  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 10;
  ctx.shadowColor = 'rgba(255, 255, 255, 0.6)';
  ctx.shadowBlur = 25;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner colorful border
  const innerBorderGradient = ctx.createLinearGradient(width, 0, 0, height);
  innerBorderGradient.addColorStop(0, '#8b00ff');
  // Violet
  innerBorderGradient.addColorStop(0.16, '#4b0082');
  // Indigo
  innerBorderGradient.addColorStop(0.33, '#0000ff');
  // Blue
  innerBorderGradient.addColorStop(0.5, '#00ff00');
  // Green
  innerBorderGradient.addColorStop(0.66, '#ffff00');
  // Yellow
  innerBorderGradient.addColorStop(0.83, '#ff7f00');
  // Orange
  innerBorderGradient.addColorStop(1, '#ff0000');
  // Red

  ctx.strokeStyle = innerBorderGradient;
  ctx.lineWidth = 3;
  ctx.shadowBlur = 15;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Corner rainbow accents
  addCornerRainbowAccents(ctx, width, height);
  ctx.restore();
}

/**
 * Add rainbow accents to corners
 */
function addCornerRainbowAccents(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  const corners = [
    {
      x: 25,
      y: 25,
    },
    {
      x: width - 25,
      y: 25,
    },
    {
      x: 25,
      y: height - 25,
    },
    {
      x: width - 25,
      y: height - 25,
    },
  ];
  corners.forEach((corner, index) => {
    const baseHue = (index * 90) % 360;
    // Draw small rainbow arcs in corners
    for (let i = 0; i < 3; i++) {
      const radius = 15 + i * 8;
      const hue = (baseHue + i * 120) % 360;
      ctx.strokeStyle = `hsla(${hue}, 100%, 70%, 0.8)`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(corner.x, corner.y, radius, 0, Math.PI * 0.5);
      ctx.stroke();
    }
  });
  ctx.restore();
}

/**
 * Add rainbow-themed signature
 */
function addRainbowSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 110;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  // Rainbow gradient for signature text
  const signatureGradient = ctx.createLinearGradient(
    signatureX - 100,
    signatureY,
    signatureX,
    signatureY,
  );
  signatureGradient.addColorStop(0, '#ff0000');
  signatureGradient.addColorStop(0.16, '#ff7f00');
  signatureGradient.addColorStop(0.33, '#ffff00');
  signatureGradient.addColorStop(0.5, '#00ff00');
  signatureGradient.addColorStop(0.66, '#0000ff');
  signatureGradient.addColorStop(0.83, '#4b0082');
  signatureGradient.addColorStop(1, '#8b00ff');
  ctx.fillStyle = signatureGradient;
  ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
  ctx.shadowBlur = 10;
  ctx.fillText(`by ${rainbowlogoGetBotName()}`, signatureX, signatureY);
  // Small rainbow swatch next to signature
  const swatchWidth = 20;
  const swatchHeight = 4;
  const swatchX = signatureX - 105;
  const swatchY = signatureY + 2;
  const swatchGradient = ctx.createLinearGradient(swatchX, swatchY, swatchX + swatchWidth, swatchY);
  swatchGradient.addColorStop(0, '#ff0000');
  swatchGradient.addColorStop(0.16, '#ff7f00');
  swatchGradient.addColorStop(0.33, '#ffff00');
  swatchGradient.addColorStop(0.5, '#00ff00');
  swatchGradient.addColorStop(0.66, '#0000ff');
  swatchGradient.addColorStop(0.83, '#4b0082');
  swatchGradient.addColorStop(1, '#8b00ff');
  ctx.fillStyle = swatchGradient;
  ctx.fillRect(swatchX, swatchY, swatchWidth, swatchHeight);
  ctx.restore();
}

// Helpers for .sl

const shadowlogoGetBotName = getBotName;

const shadowlogoGetFooter = getFooter;

const shadowlogoAddWatermark = addWatermark;

/**
 * Generate logo with dramatic shadow effects
 */
async function generateShadowLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create gradient background
  const bgGradient = ctx.createLinearGradient(0, 0, width, height);
  bgGradient.addColorStop(0, '#1a1a2e');
  bgGradient.addColorStop(0.5, '#16213e');
  bgGradient.addColorStop(1, '#0f3460');
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, width, height);
  // Add subtle texture to background
  addBackgroundTexture(ctx, width, height);
  // Create multiple shadow layers for 3D effect
  createShadowLayers(ctx, text, width, height);
  // Add main text with glow
  drawMainText(ctx, text, width, height);
  // Add floating shadow particles
  addShadowParticles(ctx, width, height);
  // Add light source effects
  addLightSource(ctx, width, height);
  shadowlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Add subtle background texture
 */
function addBackgroundTexture(ctx, width, height) {
  ctx.globalAlpha = 0.03;
  // Create noise texture
  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 2 + 0.5;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, size, size);
  }
  ctx.globalAlpha = 1.0;
  // Add vignette effect
  const vignette = ctx.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 2,
  );
  vignette.addColorStop(0, 'transparent');
  vignette.addColorStop(0.7, 'transparent');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Create multiple shadow layers for 3D depth
 */
function createShadowLayers(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  const shadowLayers = 15;
  const maxOffset = 20;
  for (let i = shadowLayers; i > 0; i--) {
    const offset = (i / shadowLayers) * maxOffset;
    const alpha = 0.1 + (i / shadowLayers) * 0.3;
    ctx.save();
    ctx.translate(centerX + offset, centerY + offset);
    // Darker shadow for deeper layers
    const darkness = 1 - i / shadowLayers;
    ctx.fillStyle = `rgba(0, 0, 0, ${alpha * darkness})`;
    ctx.font = 'bold 80px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
  // Add blurry shadow underneath
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetX = 15;
  ctx.shadowOffsetY = 15;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.font = 'bold 80px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, centerX + 15, centerY + 15);
  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}

/**
 * Draw main text with glow effect
 */
function drawMainText(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  // Inner glow effect
  ctx.shadowColor = 'rgba(255, 255, 255, 0.3)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetX = -2;
  ctx.shadowOffsetY = -2;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.font = 'bold 80px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, centerX - 2, centerY - 2);
  // Main text with metallic gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 200,
    centerY - 50,
    centerX + 200,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#e0e0e0');
  textGradient.addColorStop(0.2, '#b8b8b8');
  textGradient.addColorStop(0.5, '#909090');
  textGradient.addColorStop(0.8, '#686868');
  textGradient.addColorStop(1, '#404040');
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = textGradient;
  ctx.fillText(text, centerX, centerY);
  // Text highlight
  const highlightGradient = ctx.createLinearGradient(
    centerX - 200,
    centerY - 50,
    centerX + 200,
    centerY - 30,
  );
  highlightGradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
  highlightGradient.addColorStop(1, 'rgba(255, 255, 255, 0.2)');
  ctx.fillStyle = highlightGradient;
  ctx.globalCompositeOperation = 'screen';
  ctx.fillText(text, centerX, centerY);
  ctx.globalCompositeOperation = 'source-over';
  // Text outline
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.lineWidth = 1;
  ctx.strokeText(text, centerX, centerY);
}

/**
 * Add floating shadow particles
 */
function addShadowParticles(ctx, width, height) {
  ctx.globalAlpha = 0.6;
  // Large shadow wisps
  for (let i = 0; i < 8; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 100 + 50;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, size);
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0.8)');
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  // Small shadow particles
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 8 + 2;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;
}

/**
 * Add light source and reflections
 */
function addLightSource(ctx, width, height) {
  const lightX = width * 0.3;
  const lightY = height * 0.3;
  // Light glow
  const lightGradient = ctx.createRadialGradient(lightX, lightY, 0, lightX, lightY, 200);
  lightGradient.addColorStop(0, 'rgba(255, 255, 255, 0.1)');
  lightGradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.05)');
  lightGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = lightGradient;
  ctx.beginPath();
  ctx.arc(lightX, lightY, 200, 0, Math.PI * 2);
  ctx.fill();
  // Light rays
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const length = 300;
    ctx.beginPath();
    ctx.moveTo(lightX, lightY);
    ctx.lineTo(lightX + Math.cos(angle) * length, lightY + Math.sin(angle) * length);
    ctx.stroke();
  }
}

/**
 * Alternative: Deep shadow version
 */

/**
 * Alternative: Floating shadow version
 */

// Helpers for .sil

const silverlogoGetBotName = getBotName;

const silverlogoGetFooter = getFooter;

const silverlogoAddWatermark = addWatermark;

/**
 * Generate realistic silver metallic logo
 */
async function generateSilverLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create elegant dark background
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, 0, width, height);
  // Add subtle background texture
  drawSilverBackground(ctx, width, height);
  // Create realistic silver gradient
  const silverGradient = ctx.createLinearGradient(0, 100, 0, 300);
  silverGradient.addColorStop(0, '#F8F8F8');
  // Bright silver
  silverGradient.addColorStop(0.15, '#E8E8E8');
  // Light silver
  silverGradient.addColorStop(0.3, '#C0C0C0');
  // Pure silver
  silverGradient.addColorStop(0.5, '#A8A8A8');
  // Medium silver
  silverGradient.addColorStop(0.7, '#909090');
  // Dark silver
  silverGradient.addColorStop(0.85, '#787878');
  // Shadow silver
  silverGradient.addColorStop(1, '#606060');
  // Dark shadow

  // Main text with 3D metallic effect
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Create multiple layers for realistic 3D effect
  createSilver3DEffect(ctx, text, width, height, silverGradient);
  // Add metallic highlights and reflections
  addMetallicHighlights(ctx, text, width, height);
  // Add chrome border
  silverlogoDrawChromeBorder(ctx, width, height);
  // Add reflection effect
  addReflection(ctx, text, width, height);
  silverlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw sophisticated silver background
 */
function drawSilverBackground(ctx, width, height) {
  // Create radial gradient for depth
  const radialGradient = ctx.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 2,
  );
  radialGradient.addColorStop(0, '#2a2a2a');
  radialGradient.addColorStop(0.6, '#1a1a1a');
  radialGradient.addColorStop(1, '#0a0a0a');
  ctx.fillStyle = radialGradient;
  ctx.fillRect(0, 0, width, height);
  // Add subtle brushed metal texture
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.lineWidth = 1;
  // Brushed metal lines
  for (let i = -height; i < width + height; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + height, height);
    ctx.stroke();
  }
  // Add corner accents
  drawCornerAccents(ctx, width, height);
}

/**
 * Create realistic 3D silver effect
 */
function createSilver3DEffect(ctx, text, width, height, silverGradient) {
  const centerX = width / 2;
  const centerY = height / 2;
  const depth = 8;
  // Shadow layers for 3D depth
  for (let i = depth; i > 0; i--) {
    const offset = i;
    const alpha = 0.1 + (i / depth) * 0.3;
    ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
    ctx.fillText(text.toUpperCase(), centerX + offset, centerY + offset);
  }
  // Main silver text
  ctx.fillStyle = silverGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Inner bevel effect
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 1;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
}

/**
 * Add realistic metallic highlights
 */
function addMetallicHighlights(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  // Create highlight gradient
  const highlightGradient = ctx.createLinearGradient(
    centerX - 200,
    centerY - 50,
    centerX + 200,
    centerY - 20,
  );
  highlightGradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
  highlightGradient.addColorStop(0.3, 'rgba(255, 255, 255, 0.4)');
  highlightGradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.2)');
  highlightGradient.addColorStop(1, 'transparent');
  // Apply highlight with screen blend mode
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = highlightGradient;
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY - 2);
  // Reset composite operation
  ctx.globalCompositeOperation = 'source-over';
  // Add specular highlights
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.globalAlpha = 0.3;
  // Small highlight dots on curves
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  for (let i = 0; i < 5; i++) {
    const x = centerX - textWidth / 2 + Math.random() * textWidth;
    const y = centerY - 40 + Math.random() * 20;
    const size = Math.random() * 3 + 1;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw chrome border
 */
function silverlogoDrawChromeBorder(ctx, width, height) {
  const borderGradient = ctx.createLinearGradient(0, 0, width, height);
  borderGradient.addColorStop(0, '#E8E8E8');
  borderGradient.addColorStop(0.3, '#C0C0C0');
  borderGradient.addColorStop(0.5, '#A8A8A8');
  borderGradient.addColorStop(0.7, '#C0C0C0');
  borderGradient.addColorStop(1, '#E8E8E8');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 6;
  ctx.shadowColor = '#C0C0C0';
  ctx.shadowBlur = 15;
  // Main border
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Inner border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(30, 30, width - 60, height - 60);
}

/**
 * Add reflection effect
 */
function addReflection(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  // Create reflection transformation
  ctx.translate(centerX, centerY);
  ctx.scale(1, -0.3);
  ctx.translate(-centerX, -centerY);
  // Reflection gradient fade
  const reflectionGradient = ctx.createLinearGradient(0, centerY, 0, height);
  reflectionGradient.addColorStop(0, 'rgba(192, 192, 192, 0.3)');
  reflectionGradient.addColorStop(0.5, 'rgba(192, 192, 192, 0.1)');
  reflectionGradient.addColorStop(1, 'transparent');
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = reflectionGradient;
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  ctx.restore();
}

/**
 * Draw corner accents
 */
function drawCornerAccents(ctx, width, height) {
  ctx.strokeStyle = 'rgba(192, 192, 192, 0.3)';
  ctx.lineWidth = 2;
  const cornerSize = 25;
  // Top-left corner
  ctx.beginPath();
  ctx.moveTo(25, 25 + cornerSize);
  ctx.lineTo(25, 25);
  ctx.lineTo(25 + cornerSize, 25);
  ctx.stroke();
  // Top-right corner
  ctx.beginPath();
  ctx.moveTo(width - 25 - cornerSize, 25);
  ctx.lineTo(width - 25, 25);
  ctx.lineTo(width - 25, 25 + cornerSize);
  ctx.stroke();
  // Bottom-left corner
  ctx.beginPath();
  ctx.moveTo(25, height - 25 - cornerSize);
  ctx.lineTo(25, height - 25);
  ctx.lineTo(25 + cornerSize, height - 25);
  ctx.stroke();
  // Bottom-right corner
  ctx.beginPath();
  ctx.moveTo(width - 25 - cornerSize, height - 25);
  ctx.lineTo(width - 25, height - 25);
  ctx.lineTo(width - 25, height - 25 - cornerSize);
  ctx.stroke();
}

/**
 * Alternative: Simple silver logo for quick generation
 */

// Helpers for .sml

const smokelogoGetBotName = getBotName;

const smokelogoGetFooter = getFooter;

const smokelogoAddWatermark = addWatermark;

/**
 * Generate ethereal smoke logo with vapor effects
 */
async function generateSmokeLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create smoky background
  createSmokyBackground(ctx, width, height);
  // Draw main smoke plume
  const smokeX = width * 0.75;
  const smokeY = height * 0.7;
  drawSmokePlume(ctx, smokeX, smokeY);
  // Add floating smoke wisps
  addSmokeWisps(ctx, width, height);
  addVaporTrails(ctx, width, height);
  // Create smoky text
  drawSmokyText(ctx, text, width, height);
  // Add atmospheric effects
  addMistLayers(ctx, width, height);
  addSmokeParticles(ctx, width, height);
  // Add ember and ash effects
  smokelogoAddFloatingEmbers(ctx, width, height);
  addAshParticles(ctx, width, height);
  // Add border and signature
  drawSmokeBorder(ctx, width, height);
  addSmokeSignature(ctx, width, height);
  smokelogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create smoky background with gradient
 */
function createSmokyBackground(ctx, width, height) {
  // Smoky gradient background
  const backgroundGradient = ctx.createLinearGradient(0, 0, 0, height);
  backgroundGradient.addColorStop(0, '#1a1a2a');
  // Deep blue-gray
  backgroundGradient.addColorStop(0.3, '#2d2d4a');
  // Medium gray
  backgroundGradient.addColorStop(0.6, '#4a4a6a');
  // Light gray
  backgroundGradient.addColorStop(1, '#1a1a2a');
  // Deep blue-gray

  ctx.fillStyle = backgroundGradient;
  ctx.fillRect(0, 0, width, height);
  // Add subtle smoke patterns in background
  addBackgroundSmoke(ctx, width, height);
}

/**
 * Add subtle smoke patterns in background
 */
function addBackgroundSmoke(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.1;
  for (let i = 0; i < 8; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 80 + Math.random() * 120;
    const smokeGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
    smokeGradient.addColorStop(0, 'rgba(150, 150, 180, 0.4)');
    smokeGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = smokeGradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw main smoke plume
 */
function drawSmokePlume(ctx, centerX, centerY) {
  ctx.save();
  // Smoke plume base (multiple layers)
  const plumeLayers = [
    {
      size: 120,
      alpha: 0.3,
      yOffset: -80,
    },
    {
      size: 100,
      alpha: 0.4,
      yOffset: -120,
    },
    {
      size: 80,
      alpha: 0.5,
      yOffset: -160,
    },
    {
      size: 60,
      alpha: 0.6,
      yOffset: -200,
    },
    {
      size: 40,
      alpha: 0.7,
      yOffset: -240,
    },
  ];
  plumeLayers.forEach((layer, index) => {
    drawSmokeLayer(ctx, centerX, centerY + layer.yOffset, layer.size, layer.alpha, index);
  });
  // Smoke source (ember/incense)
  drawSmokeSource(ctx, centerX, centerY);
  ctx.restore();
}

/**
 * Draw individual smoke layer
 */
function drawSmokeLayer(ctx, x, y, size, alpha, layerIndex) {
  const smokeGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
  smokeGradient.addColorStop(0, `rgba(220, 220, 240, ${alpha})`);
  smokeGradient.addColorStop(0.5, `rgba(180, 180, 200, ${alpha * 0.7})`);
  smokeGradient.addColorStop(1, `rgba(120, 120, 150, ${alpha * 0.3})`);
  ctx.fillStyle = smokeGradient;
  ctx.beginPath();
  // Create organic smoke shape with bezier curves
  const wobble = size * 0.3;
  ctx.moveTo(x - size * 0.3, y);
  ctx.bezierCurveTo(
    x - size * 0.6,
    y - size * 0.2 + Math.sin(layerIndex) * wobble,
    x - size * 0.4,
    y - size * 0.6 + Math.cos(layerIndex * 0.7) * wobble,
    x,
    y - size,
  );
  ctx.bezierCurveTo(
    x + size * 0.4,
    y - size * 0.6 + Math.sin(layerIndex * 0.5) * wobble,
    x + size * 0.6,
    y - size * 0.2 + Math.cos(layerIndex * 0.3) * wobble,
    x + size * 0.3,
    y,
  );
  ctx.bezierCurveTo(
    x + size * 0.2,
    y + size * 0.1,
    x - size * 0.2,
    y + size * 0.1,
    x - size * 0.3,
    y,
  );
  ctx.closePath();
  ctx.fill();
  // Add smoke wisps within the layer
  addSmokeWispsToLayer(ctx, x, y - size * 0.5, size * 0.8, alpha);
}

/**
 * Add smoke wisps to main layer
 */
function addSmokeWispsToLayer(ctx, centerX, centerY, size, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha * 0.8;
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const distance = size * 0.3;
    const wispX = centerX + Math.cos(angle) * distance;
    const wispY = centerY + Math.sin(angle) * distance;
    const wispSize = size * 0.2;
    const wispGradient = ctx.createRadialGradient(wispX, wispY, 0, wispX, wispY, wispSize);
    wispGradient.addColorStop(0, `rgba(240, 240, 255, ${alpha})`);
    wispGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = wispGradient;
    ctx.beginPath();
    ctx.arc(wispX, wispY, wispSize, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw smoke source (ember/incense)
 */
function drawSmokeSource(ctx, centerX, centerY) {
  // Ember glow
  const emberGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, 15);
  emberGradient.addColorStop(0, 'rgba(255, 100, 50, 0.9)');
  emberGradient.addColorStop(0.5, 'rgba(255, 50, 0, 0.6)');
  emberGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = emberGradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 15, 0, Math.PI * 2);
  ctx.fill();
  // Ember core
  ctx.fillStyle = 'rgba(255, 150, 100, 0.8)';
  ctx.beginPath();
  ctx.arc(centerX, centerY, 8, 0, Math.PI * 2);
  ctx.fill();
  // Bright ember center
  ctx.fillStyle = 'rgba(255, 255, 200, 0.9)';
  ctx.beginPath();
  ctx.arc(centerX, centerY, 4, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Add floating smoke wisps throughout scene
 */
function addSmokeWisps(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  // Large smoke wisps
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 20 + Math.random() * 40;
    const alpha = 0.3 + Math.random() * 0.4;
    drawSmokeWisp(ctx, x, y, size, alpha);
  }
  // Medium smoke wisps
  for (let i = 0; i < 20; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 10 + Math.random() * 20;
    const alpha = 0.4 + Math.random() * 0.3;
    drawSmokeWisp(ctx, x, y, size, alpha);
  }
  ctx.restore();
}

/**
 * Draw individual smoke wisp
 */
function drawSmokeWisp(ctx, x, y, size, alpha) {
  const wispGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
  wispGradient.addColorStop(0, `rgba(220, 220, 240, ${alpha})`);
  wispGradient.addColorStop(0.7, `rgba(180, 180, 200, ${alpha * 0.6})`);
  wispGradient.addColorStop(1, `rgba(120, 120, 150, ${alpha * 0.2})`);
  ctx.fillStyle = wispGradient;
  ctx.beginPath();
  // Organic wisp shape
  const wobble = size * 0.4;
  ctx.moveTo(x - size * 0.3, y);
  ctx.bezierCurveTo(
    x - size * 0.5,
    y - size * 0.2 + Math.random() * wobble,
    x - size * 0.3,
    y - size * 0.5 + Math.random() * wobble,
    x,
    y - size,
  );
  ctx.bezierCurveTo(
    x + size * 0.3,
    y - size * 0.5 + Math.random() * wobble,
    x + size * 0.5,
    y - size * 0.2 + Math.random() * wobble,
    x + size * 0.3,
    y,
  );
  ctx.bezierCurveTo(
    x + size * 0.2,
    y + size * 0.1,
    x - size * 0.2,
    y + size * 0.1,
    x - size * 0.3,
    y,
  );
  ctx.closePath();
  ctx.fill();
}

/**
 * Add vapor trails floating upward
 */
function addVaporTrails(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.4;
  for (let i = 0; i < 8; i++) {
    const startX = Math.random() * width;
    const startY = height + 20;
    const endX = startX + (Math.random() - 0.5) * 60;
    const endY = Math.random() * height * 0.5;
    const trailWidth = 5 + Math.random() * 10;
    const trailGradient = ctx.createLinearGradient(startX, startY, endX, endY);
    trailGradient.addColorStop(0, 'rgba(200, 200, 220, 0.6)');
    trailGradient.addColorStop(0.5, 'rgba(160, 160, 180, 0.4)');
    trailGradient.addColorStop(1, 'transparent');
    ctx.strokeStyle = trailGradient;
    ctx.lineWidth = trailWidth;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.bezierCurveTo(
      startX + (Math.random() - 0.5) * 40,
      startY - 80,
      endX + (Math.random() - 0.5) * 40,
      endY + 40,
      endX,
      endY,
    );
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw smoky text with vapor effects
 */
function drawSmokyText(ctx, text, width, height) {
  const centerX = width * 0.35;
  const centerY = height * 0.6;
  ctx.save();
  // Text smoke glow
  ctx.shadowColor = 'rgba(150, 150, 180, 0.8)';
  ctx.shadowBlur = 30;
  // Smoky text gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 100,
    centerY - 50,
    centerX + 100,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#E8E8F0');
  // Light gray
  textGradient.addColorStop(0.3, '#C8C8D8');
  // Medium gray
  textGradient.addColorStop(0.7, '#A8A8C0');
  // Dark gray
  textGradient.addColorStop(1, '#E8E8F0');
  // Light gray

  ctx.font = 'bold 70px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Inner text vapor
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(240, 240, 255, 0.7)';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Text outline
  ctx.strokeStyle = 'rgba(200, 200, 220, 0.8)';
  ctx.lineWidth = 2;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Add smoke effects to text
  addTextSmoke(ctx, text, centerX, centerY);
  ctx.restore();
}

/**
 * Add smoke effects to text
 */
function addTextSmoke(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.3;
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 70;
  // Add rising vapor from text
  for (let i = 0; i < 15; i++) {
    const vaporX = centerX - textWidth / 2 + Math.random() * textWidth;
    const vaporY = centerY + textHeight / 2;
    const vaporHeight = 10 + Math.random() * 30;
    const vaporWidth = 2 + Math.random() * 4;
    const vaporGradient = ctx.createLinearGradient(vaporX, vaporY, vaporX, vaporY - vaporHeight);
    vaporGradient.addColorStop(0, 'rgba(200, 200, 220, 0.6)');
    vaporGradient.addColorStop(1, 'transparent');
    ctx.strokeStyle = vaporGradient;
    ctx.lineWidth = vaporWidth;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(vaporX, vaporY);
    ctx.lineTo(vaporX, vaporY - vaporHeight);
    ctx.stroke();
  }
  // Add smoke wisps around text
  for (let i = 0; i < 8; i++) {
    const wispX = centerX - textWidth / 2 + Math.random() * textWidth;
    const wispY = centerY - textHeight / 2 + Math.random() * textHeight;
    const wispSize = 5 + Math.random() * 10;
    const wispGradient = ctx.createRadialGradient(wispX, wispY, 0, wispX, wispY, wispSize);
    wispGradient.addColorStop(0, 'rgba(220, 220, 240, 0.5)');
    wispGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = wispGradient;
    ctx.beginPath();
    ctx.arc(wispX, wispY, wispSize, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add mist layers for atmospheric depth
 */
function addMistLayers(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.2;
  // Ground mist
  const groundMist = ctx.createLinearGradient(0, height * 0.7, 0, height);
  groundMist.addColorStop(0, 'rgba(120, 120, 150, 0.4)');
  groundMist.addColorStop(1, 'transparent');
  ctx.fillStyle = groundMist;
  ctx.fillRect(0, height * 0.7, width, height * 0.3);
  // Floating mist patches
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * width;
    const y = height * 0.3 + Math.random() * height * 0.4;
    const size = 60 + Math.random() * 80;
    const mistGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
    mistGradient.addColorStop(0, 'rgba(150, 150, 180, 0.3)');
    mistGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = mistGradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add smoke particles floating in air
 */
function addSmokeParticles(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 4;
    const gray = 180 + Math.random() * 40;
    const alpha = 0.3 + Math.random() * 0.4;
    ctx.fillStyle = `rgba(${gray}, ${gray}, ${gray + 20}, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Particle motion blur
    const trailLength = 3 + Math.random() * 8;
    const trailAngle = Math.random() * Math.PI * 2;
    ctx.strokeStyle = `rgba(${gray}, ${gray}, ${gray + 20}, ${alpha * 0.5})`;
    ctx.lineWidth = size * 0.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(trailAngle) * trailLength, y + Math.sin(trailAngle) * trailLength);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add floating embers from smoke source
 */
function smokelogoAddFloatingEmbers(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 20; i++) {
    const x = width * 0.7 + (Math.random() - 0.5) * 100;
    const y = height * 0.5 + Math.random() * height * 0.4;
    const size = 1 + Math.random() * 3;
    const brightness = 0.6 + Math.random() * 0.4;
    // Ember glow
    ctx.fillStyle = `rgba(255, 200, 100, ${brightness})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Ember trail
    const trailLength = 5 + Math.random() * 10;
    const trailAngle = -Math.PI * 0.5 + (Math.random() - 0.5) * 0.5;
    ctx.strokeStyle = `rgba(255, 150, 50, ${brightness * 0.5})`;
    ctx.lineWidth = size * 0.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(trailAngle) * trailLength, y + Math.sin(trailAngle) * trailLength);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add ash particles floating down
 */
function addAshParticles(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 2;
    const gray = 80 + Math.random() * 40;
    ctx.fillStyle = `rgba(${gray}, ${gray}, ${gray}, 0.7)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Ash trail (falling down)
    const trailLength = 3 + Math.random() * 6;
    ctx.strokeStyle = `rgba(${gray}, ${gray}, ${gray}, 0.4)`;
    ctx.lineWidth = size * 0.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + trailLength);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw smoke-themed border
 */
function drawSmokeBorder(ctx, width, height) {
  ctx.save();
  // Smoke border gradient
  const borderGradient = ctx.createLinearGradient(0, 0, width, 0);
  borderGradient.addColorStop(0, '#A8A8C0');
  borderGradient.addColorStop(0.3, '#C8C8D8');
  borderGradient.addColorStop(0.5, '#E8E8F0');
  borderGradient.addColorStop(0.7, '#C8C8D8');
  borderGradient.addColorStop(1, '#A8A8C0');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 10;
  ctx.shadowColor = 'rgba(150, 150, 180, 0.6)';
  ctx.shadowBlur = 20;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner vapor border
  ctx.strokeStyle = 'rgba(200, 200, 220, 0.6)';
  ctx.lineWidth = 3;
  ctx.shadowBlur = 15;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Add smoke wisp corners
  addSmokeCorners(ctx, width, height);
  ctx.restore();
}

/**
 * Add smoke wisp corners
 */
function addSmokeCorners(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  const corners = [
    {
      x: 25,
      y: 25,
    },
    {
      x: width - 25,
      y: 25,
    },
    {
      x: 25,
      y: height - 25,
    },
    {
      x: width - 25,
      y: height - 25,
    },
  ];
  corners.forEach((corner) => {
    const wispGradient = ctx.createRadialGradient(corner.x, corner.y, 0, corner.x, corner.y, 12);
    wispGradient.addColorStop(0, 'rgba(220, 220, 240, 0.8)');
    wispGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = wispGradient;
    ctx.beginPath();
    ctx.arc(corner.x, corner.y, 12, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add smoke-themed signature
 */
function addSmokeSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 110;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.fillStyle = 'rgba(200, 200, 220, 0.9)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(150, 150, 180, 0.6)';
  ctx.shadowBlur = 10;
  ctx.fillText(`by ${smokelogoGetBotName()}`, signatureX, signatureY);
  // Small smoke wisp next to signature
  const wispGradient = ctx.createRadialGradient(
    signatureX + 5,
    signatureY - 8,
    0,
    signatureX + 5,
    signatureY - 8,
    6,
  );
  wispGradient.addColorStop(0, 'rgba(220, 220, 240, 0.8)');
  wispGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = wispGradient;
  ctx.beginPath();
  ctx.arc(signatureX + 5, signatureY - 8, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Helpers for .stl

const steellogoGetBotName = getBotName;

const steellogoGetFooter = getFooter;

const steellogoAddWatermark = addWatermark;

/**
 * Generate industrial steel metallic logo
 */
async function generateSteelLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create industrial dark background
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, 0, width, height);
  // Add industrial background texture
  drawIndustrialBackground(ctx, width, height);
  // Create realistic steel gradient (cool gray tones)
  const steelGradient = ctx.createLinearGradient(0, 100, 0, 300);
  steelGradient.addColorStop(0, '#F0F0F0');
  // Bright steel
  steelGradient.addColorStop(0.15, '#D8D8D8');
  // Light steel
  steelGradient.addColorStop(0.3, '#B8B8B8');
  // Medium steel
  steelGradient.addColorStop(0.45, '#989898');
  // Steel gray
  steelGradient.addColorStop(0.6, '#787878');
  // Dark steel
  steelGradient.addColorStop(0.75, '#585858');
  // Shadow steel
  steelGradient.addColorStop(0.9, '#404040');
  // Deep shadow
  steelGradient.addColorStop(1, '#282828');
  // Dark base

  // Main text with industrial steel effect
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Create industrial 3D steel effect
  createSteel3DEffect(ctx, text, width, height, steelGradient);
  // Add steel-specific highlights and textures
  addSteelHighlights(ctx, text, width, height);
  // Add industrial border
  drawIndustrialBorder(ctx, width, height);
  // Add welding and metal texture
  addMetalTexture(ctx, width, height);
  // Add June-X signature
  steellogoAddSignature(ctx, width, height);
  steellogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw industrial background texture
 */
function drawIndustrialBackground(ctx, width, height) {
  // Create metallic background gradient
  const radialGradient = ctx.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 1.5,
  );
  radialGradient.addColorStop(0, '#2a2a2a');
  radialGradient.addColorStop(0.4, '#1a1a1a');
  radialGradient.addColorStop(0.8, '#0a0a0a');
  radialGradient.addColorStop(1, '#000000');
  ctx.fillStyle = radialGradient;
  ctx.fillRect(0, 0, width, height);
  // Add brushed metal texture
  ctx.strokeStyle = 'rgba(100, 100, 100, 0.1)';
  ctx.lineWidth = 1;
  // Horizontal brushing (industrial finish)
  for (let y = 0; y < height; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  // Add industrial grid pattern
  ctx.strokeStyle = 'rgba(80, 80, 80, 0.2)';
  ctx.lineWidth = 0.5;
  for (let x = 0; x < width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

/**
 * Create industrial 3D steel effect
 */
function createSteel3DEffect(ctx, text, width, height, steelGradient) {
  const centerX = width / 2;
  const centerY = height / 2;
  const depth = 8;
  // Heavy shadow layers for industrial depth
  for (let i = depth; i > 0; i--) {
    const offset = i * 1.5;
    const alpha = 0.1 + (i / depth) * 0.3;
    ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
    ctx.fillText(text.toUpperCase(), centerX + offset, centerY + offset);
  }
  // Main steel text with industrial weight
  ctx.fillStyle = steelGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Industrial edge bevel
  ctx.strokeStyle = 'rgba(200, 200, 200, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
}

/**
 * Add steel-specific highlights (cool metallic reflections)
 */
function addSteelHighlights(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  // Primary steel highlight (cool gray-white)
  const primaryHighlight = ctx.createLinearGradient(
    centerX - 250,
    centerY - 50,
    centerX + 250,
    centerY - 10,
  );
  primaryHighlight.addColorStop(0, 'rgba(255, 255, 255, 0)');
  primaryHighlight.addColorStop(0.3, 'rgba(255, 255, 255, 0.7)');
  primaryHighlight.addColorStop(0.5, 'rgba(255, 255, 255, 0.8)');
  primaryHighlight.addColorStop(0.7, 'rgba(255, 255, 255, 0.6)');
  primaryHighlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = primaryHighlight;
  ctx.font = 'bold 84px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY - 2);
  // Reset for specular highlights
  ctx.globalCompositeOperation = 'source-over';
  // Add industrial steel reflection points
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  const reflectionPoints = [
    {
      x: -0.35,
      y: -0.35,
      size: 5,
      alpha: 0.8,
    },
    {
      x: -0.15,
      y: -0.4,
      size: 6,
      alpha: 0.9,
    },
    {
      x: 0.05,
      y: -0.35,
      size: 4,
      alpha: 0.7,
    },
    {
      x: 0.25,
      y: -0.4,
      size: 5,
      alpha: 0.8,
    },
    {
      x: 0.4,
      y: -0.3,
      size: 3,
      alpha: 0.6,
    },
  ];
  reflectionPoints.forEach((point) => {
    const x = centerX + (point.x * textWidth) / 2;
    const y = centerY + point.y * 45;
    ctx.fillStyle = `rgba(255, 255, 255, ${point.alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, point.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw industrial steel border
 */
function drawIndustrialBorder(ctx, width, height) {
  // Outer steel border with industrial finish
  const steelBorder = ctx.createLinearGradient(0, 0, width, height);
  steelBorder.addColorStop(0, '#E0E0E0');
  steelBorder.addColorStop(0.25, '#B0B0B0');
  steelBorder.addColorStop(0.5, '#808080');
  steelBorder.addColorStop(0.75, '#B0B0B0');
  steelBorder.addColorStop(1, '#E0E0E0');
  ctx.strokeStyle = steelBorder;
  ctx.lineWidth = 8;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 15;
  ctx.strokeRect(16, 16, width - 32, height - 32);
  // Inner industrial line
  ctx.strokeStyle = 'rgba(150, 150, 150, 0.4)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(28, 28, width - 56, height - 56);
  // Add industrial rivets
  drawIndustrialRivets(ctx, width, height);
}

/**
 * Draw industrial rivets
 */
function drawIndustrialRivets(ctx, width, height) {
  ctx.fillStyle = '#909090';
  const rivetPositions = [
    {
      x: 30,
      y: 30,
    },
    {
      x: width - 30,
      y: 30,
    },
    {
      x: 30,
      y: height - 30,
    },
    {
      x: width - 30,
      y: height - 30,
    },
    {
      x: width / 2,
      y: 30,
    },
    {
      x: width / 2,
      y: height - 30,
    },
    {
      x: 30,
      y: height / 2,
    },
    {
      x: width - 30,
      y: height / 2,
    },
  ];
  rivetPositions.forEach((pos) => {
    // Rivet base
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 5, 0, Math.PI * 2);
    ctx.fill();
    // Rivet highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.beginPath();
    ctx.arc(pos.x - 1.5, pos.y - 1.5, 1.5, 0, Math.PI * 2);
    ctx.fill();
    // Reset color
    ctx.fillStyle = '#909090';
  });
}

/**
 * Add metal texture and welding effects
 */
function addMetalTexture(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  // Add machining marks
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const length = 10 + Math.random() * 30;
    const angle = Math.random() * Math.PI;
    ctx.strokeStyle = 'rgba(150, 150, 150, 0.4)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  // Add welding spots
  for (let i = 0; i < 20; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 2 + Math.random() * 4;
    // Welding glow
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, size * 2);
    gradient.addColorStop(0, 'rgba(255, 200, 100, 0.6)');
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, size * 2, 0, Math.PI * 2);
    ctx.fill();
    // Welding center
    ctx.fillStyle = 'rgba(255, 150, 50, 0.8)';
    ctx.beginPath();
    ctx.arc(x, y, size * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add June-X signature
 */
function steellogoAddSignature(ctx, width, height) {
  ctx.save();
  // Position signature at bottom right
  const signatureX = width - 120;
  const signatureY = height - 20;
  // Signature style - small, italic, subtle
  ctx.font = 'italic 12px "Arial"';
  ctx.fillStyle = 'rgba(150, 150, 150, 0.6)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  // Add signature
  ctx.fillText(`by ${steellogoGetBotName()}`, signatureX, signatureY);
  // Add subtle underline
  ctx.strokeStyle = 'rgba(150, 150, 150, 0.3)';
  ctx.lineWidth = 0.5;
  const textWidth = ctx.measureText(`by ${steellogoGetBotName()}`).width;
  ctx.beginPath();
  ctx.moveTo(signatureX - textWidth, signatureY + 2);
  ctx.lineTo(signatureX, signatureY + 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Alternative: Simple steel logo
 */

// Helpers for .sul

const sunlogoGetBotName = getBotName;

const sunlogoGetFooter = getFooter;

const sunlogoAddWatermark = addWatermark;

/**
 * Generate brilliant sun logo with solar effects
 */
async function generateSunLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create sky background
  createSkyBackground(ctx, width, height);
  // Generate realistic sun with corona
  const sunX = width * 0.75;
  const sunY = height * 0.35;
  const sunSize = 80;
  drawRealisticSun(ctx, sunX, sunY, sunSize);
  // Add solar flares and prominences
  addSolarFlares(ctx, sunX, sunY, sunSize);
  addSunProminences(ctx, sunX, sunY, sunSize);
  // Add sun rays and light beams
  addSunRays(ctx, sunX, sunY, sunSize);
  addLightBeams(ctx, width, height);
  // Create radiant text
  drawRadiantText(ctx, text, width, height);
  // Add atmospheric effects
  sunlogoAddLensFlare(ctx, sunX, sunY, sunSize);
  addHeatHaze(ctx, width, height);
  // Add sun particles and sparkles
  addSolarParticles(ctx, width, height);
  addSunSparkles(ctx, width, height);
  // Add border and signature
  drawSolarBorder(ctx, width, height);
  addSunSignature(ctx, width, height);
  sunlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create sky background with gradient
 */
function createSkyBackground(ctx, width, height) {
  // Sky gradient from light blue to orange
  const skyGradient = ctx.createLinearGradient(0, 0, 0, height);
  skyGradient.addColorStop(0, '#87CEEB');
  // Light sky blue
  skyGradient.addColorStop(0.3, '#4682B4');
  // Steel blue
  skyGradient.addColorStop(0.7, '#FF8C00');
  // Dark orange
  skyGradient.addColorStop(1, '#FF4500');
  // Orange red

  ctx.fillStyle = skyGradient;
  ctx.fillRect(0, 0, width, height);
  // Add some soft clouds
  addSkyClouds(ctx, width, height);
}

/**
 * Add soft clouds to sky background
 */
function addSkyClouds(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  const clouds = [
    {
      x: width * 0.2,
      y: height * 0.2,
      size: 60,
    },
    {
      x: width * 0.6,
      y: height * 0.15,
      size: 80,
    },
    {
      x: width * 0.4,
      y: height * 0.25,
      size: 50,
    },
    {
      x: width * 0.8,
      y: height * 0.3,
      size: 70,
    },
  ];
  clouds.forEach((cloud) => {
    const gradient = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, cloud.size);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0.2)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cloud.x, cloud.y, cloud.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw realistic sun with multiple layers
 */
function drawRealisticSun(ctx, centerX, centerY, size) {
  ctx.save();
  // Outer corona glow
  const coronaGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, size * 3);
  coronaGradient.addColorStop(0, 'rgba(255, 255, 200, 0.8)');
  coronaGradient.addColorStop(0.3, 'rgba(255, 200, 100, 0.6)');
  coronaGradient.addColorStop(0.7, 'rgba(255, 150, 50, 0.3)');
  coronaGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = coronaGradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, size * 3, 0, Math.PI * 2);
  ctx.fill();
  // Middle corona
  const middleCorona = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, size * 2);
  middleCorona.addColorStop(0, 'rgba(255, 255, 150, 0.9)');
  middleCorona.addColorStop(0.5, 'rgba(255, 200, 100, 0.7)');
  middleCorona.addColorStop(1, 'rgba(255, 150, 50, 0.4)');
  ctx.fillStyle = middleCorona;
  ctx.beginPath();
  ctx.arc(centerX, centerY, size * 2, 0, Math.PI * 2);
  ctx.fill();
  // Main sun body
  const sunGradient = ctx.createRadialGradient(
    centerX - size * 0.2,
    centerY - size * 0.2,
    0,
    centerX,
    centerY,
    size,
  );
  sunGradient.addColorStop(0, '#FFFF00');
  // Bright yellow
  sunGradient.addColorStop(0.3, '#FFD700');
  // Gold
  sunGradient.addColorStop(0.7, '#FF8C00');
  // Dark orange
  sunGradient.addColorStop(1, '#FF4500');
  // Orange red

  ctx.fillStyle = sunGradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, size, 0, Math.PI * 2);
  ctx.fill();
  // Sun surface details (sunspots and granules)
  addSunSurfaceDetails(ctx, centerX, centerY, size);
  // Inner core glow
  ctx.fillStyle = 'rgba(255, 255, 200, 0.6)';
  ctx.beginPath();
  ctx.arc(centerX, centerY, size * 0.7, 0, Math.PI * 2);
  ctx.fill();
  // Brightest core
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.beginPath();
  ctx.arc(centerX, centerY, size * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Add sun surface details (sunspots and granules)
 */
function addSunSurfaceDetails(ctx, centerX, centerY, sunSize) {
  ctx.save();
  ctx.globalAlpha = 0.4;
  // Sunspots (dark areas)
  const sunspots = [
    {
      x: -0.3,
      y: -0.2,
      size: 0.1,
    },
    {
      x: 0.4,
      y: 0.1,
      size: 0.08,
    },
    {
      x: -0.2,
      y: 0.4,
      size: 0.12,
    },
    {
      x: 0.3,
      y: -0.3,
      size: 0.09,
    },
  ];
  sunspots.forEach((spot) => {
    const x = centerX + spot.x * sunSize;
    const y = centerY + spot.y * sunSize;
    const size = spot.size * sunSize;
    ctx.fillStyle = 'rgba(200, 100, 50, 0.6)';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Sunspot umbra (darker center)
    ctx.fillStyle = 'rgba(150, 70, 30, 0.8)';
    ctx.beginPath();
    ctx.arc(x, y, size * 0.5, 0, Math.PI * 2);
    ctx.fill();
  });
  // Solar granules (bright spots)
  for (let i = 0; i < 30; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.random() * sunSize * 0.8;
    const x = centerX + Math.cos(angle) * distance;
    const y = centerY + Math.sin(angle) * distance;
    const size = 2 + Math.random() * 5;
    ctx.fillStyle = 'rgba(255, 255, 200, 0.7)';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add solar flares (intense magnetic eruptions)
 */
function addSolarFlares(ctx, centerX, centerY, sunSize) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.6;
  const flares = [
    {
      angle: 0.8,
      length: sunSize * 4,
      intensity: 0.8,
    },
    {
      angle: 2.2,
      length: sunSize * 3,
      intensity: 0.7,
    },
    {
      angle: 3.8,
      length: sunSize * 5,
      intensity: 0.9,
    },
    {
      angle: 5.1,
      length: sunSize * 3.5,
      intensity: 0.6,
    },
  ];
  flares.forEach((flare) => {
    const flareGradient = ctx.createLinearGradient(
      centerX,
      centerY,
      centerX + Math.cos(flare.angle) * flare.length,
      centerY + Math.sin(flare.angle) * flare.length,
    );
    flareGradient.addColorStop(0, `rgba(255, 255, 200, ${flare.intensity})`);
    flareGradient.addColorStop(0.5, `rgba(255, 200, 100, ${flare.intensity * 0.7})`);
    flareGradient.addColorStop(1, `rgba(255, 150, 50, ${flare.intensity * 0.3})`);
    ctx.strokeStyle = flareGradient;
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(
      centerX + Math.cos(flare.angle) * flare.length,
      centerY + Math.sin(flare.angle) * flare.length,
    );
    ctx.stroke();
    // Flare glow
    ctx.strokeStyle = `rgba(255, 200, 100, ${flare.intensity * 0.4})`;
    ctx.lineWidth = 30;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(
      centerX + Math.cos(flare.angle) * flare.length,
      centerY + Math.sin(flare.angle) * flare.length,
    );
    ctx.stroke();
  });
  ctx.restore();
}

/**
 * Add sun prominences (looping magnetic fields)
 */
function addSunProminences(ctx, centerX, centerY, sunSize) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.5;
  // Create looping prominence shapes
  for (let i = 0; i < 6; i++) {
    const startAngle = (i / 6) * Math.PI * 2;
    const controlAngle = startAngle + Math.PI * 0.3;
    const endAngle = startAngle + Math.PI * 0.6;
    const startX = centerX + Math.cos(startAngle) * sunSize;
    const startY = centerY + Math.sin(startAngle) * sunSize;
    const controlX = centerX + Math.cos(controlAngle) * sunSize * 2;
    const controlY = centerY + Math.sin(controlAngle) * sunSize * 2;
    const endX = centerX + Math.cos(endAngle) * sunSize * 1.5;
    const endY = centerY + Math.sin(endAngle) * sunSize * 1.5;
    const gradient = ctx.createLinearGradient(startX, startY, endX, endY);
    gradient.addColorStop(0, 'rgba(255, 100, 50, 0.8)');
    gradient.addColorStop(1, 'rgba(255, 200, 100, 0.4)');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(controlX, controlY, endX, endY);
    ctx.stroke();
    // Prominence glow
    ctx.strokeStyle = 'rgba(255, 150, 50, 0.3)';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(controlX, controlY, endX, endY);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add sun rays radiating outward
 */
function addSunRays(ctx, centerX, centerY, sunSize) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.4;
  // Multiple layers of rays
  for (let layer = 0; layer < 3; layer++) {
    const rayCount = 24 + layer * 8;
    const rayLength = sunSize * (3 + layer);
    const rayWidth = 4 - layer;
    for (let i = 0; i < rayCount; i++) {
      const angle = (i / rayCount) * Math.PI * 2;
      const variation = Math.sin(angle * 5 + layer) * 0.2;
      const currentAngle = angle + variation;
      const gradient = ctx.createLinearGradient(
        centerX,
        centerY,
        centerX + Math.cos(currentAngle) * rayLength,
        centerY + Math.sin(currentAngle) * rayLength,
      );
      gradient.addColorStop(0, `rgba(255, 255, 200, ${0.8 - layer * 0.2})`);
      gradient.addColorStop(0.7, `rgba(255, 200, 100, ${0.5 - layer * 0.15})`);
      gradient.addColorStop(1, 'transparent');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = rayWidth;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(
        centerX + Math.cos(currentAngle) * rayLength,
        centerY + Math.sin(currentAngle) * rayLength,
      );
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Add light beams across the scene
 */
function addLightBeams(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.2;
  // Create light beams from sun direction
  for (let i = 0; i < 5; i++) {
    const beamX = width * 0.75 + (Math.random() - 0.5) * 100;
    const beamWidth = 30 + Math.random() * 50;
    const beamGradient = ctx.createLinearGradient(beamX, 0, beamX, height);
    beamGradient.addColorStop(0, 'rgba(255, 255, 200, 0.6)');
    beamGradient.addColorStop(0.5, 'rgba(255, 200, 100, 0.3)');
    beamGradient.addColorStop(1, 'transparent');
    ctx.fillStyle = beamGradient;
    ctx.fillRect(beamX - beamWidth / 2, 0, beamWidth, height);
  }
  ctx.restore();
}

/**
 * Draw radiant text with sun-inspired colors
 */
function drawRadiantText(ctx, text, width, height) {
  const centerX = width * 0.35;
  const centerY = height * 0.6;
  ctx.save();
  // Text glow effect
  ctx.shadowColor = 'rgba(255, 200, 50, 0.8)';
  ctx.shadowBlur = 40;
  // Main text with sun gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 100,
    centerY - 50,
    centerX + 100,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#FFFF00');
  // Bright yellow
  textGradient.addColorStop(0.3, '#FFD700');
  // Gold
  textGradient.addColorStop(0.7, '#FF8C00');
  // Orange
  textGradient.addColorStop(1, '#FF4500');
  // Red orange

  ctx.font = 'bold 70px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Bright inner text
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(255, 255, 200, 0.8)';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Text outline for definition
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 2;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Add solar energy to text
  addTextSolarEnergy(ctx, text, centerX, centerY);
  ctx.restore();
}

/**
 * Add solar energy effects to text
 */
function addTextSolarEnergy(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 70;
  // Add energy sparks around text
  for (let i = 0; i < 25; i++) {
    const sparkX = centerX - textWidth / 2 + Math.random() * textWidth;
    const sparkY = centerY - textHeight / 2 + Math.random() * textHeight;
    const sparkSize = 1 + Math.random() * 4;
    const sparkAngle = Math.random() * Math.PI * 2;
    const sparkLength = 5 + Math.random() * 15;
    ctx.strokeStyle = `rgba(255, 255, 200, ${0.5 + Math.random() * 0.4})`;
    ctx.lineWidth = sparkSize;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sparkX, sparkY);
    ctx.lineTo(
      sparkX + Math.cos(sparkAngle) * sparkLength,
      sparkY + Math.sin(sparkAngle) * sparkLength,
    );
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add lens flare effects
 */
function sunlogoAddLensFlare(ctx, sunX, sunY, sunSize) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.3;
  // Main flare circle
  const flareGradient = ctx.createRadialGradient(
    sunX - sunSize * 0.5,
    sunY - sunSize * 0.5,
    0,
    sunX,
    sunY,
    sunSize * 4,
  );
  flareGradient.addColorStop(0, 'rgba(255, 255, 200, 0.8)');
  flareGradient.addColorStop(0.3, 'rgba(255, 200, 100, 0.5)');
  flareGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = flareGradient;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunSize * 4, 0, Math.PI * 2);
  ctx.fill();
  // Secondary flares
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    const distance = sunSize * 2;
    const flareX = sunX + Math.cos(angle) * distance;
    const flareY = sunY + Math.sin(angle) * distance;
    const flareSize = sunSize * (0.5 + Math.random() * 0.5);
    const smallFlare = ctx.createRadialGradient(flareX, flareY, 0, flareX, flareY, flareSize);
    smallFlare.addColorStop(0, 'rgba(255, 255, 200, 0.6)');
    smallFlare.addColorStop(1, 'transparent');
    ctx.fillStyle = smallFlare;
    ctx.beginPath();
    ctx.arc(flareX, flareY, flareSize, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add heat haze distortion effects
 */
function addHeatHaze(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.1;
  // Create wavy heat distortion lines
  for (let y = height * 0.3; y < height * 0.8; y += 10) {
    ctx.strokeStyle = `rgba(255, 200, 100, ${0.2 + Math.random() * 0.3})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= width; x += 5) {
      const waveY = y + Math.sin(x * 0.02 + y * 0.01) * 3;
      if (x === 0) {
        ctx.moveTo(x, waveY);
      } else {
        ctx.lineTo(x, waveY);
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Add solar particles floating in air
 */
function addSolarParticles(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 5;
    const brightness = 0.6 + Math.random() * 0.4;
    // Solar particle with warm color
    ctx.fillStyle = `rgba(255, 255, 200, ${brightness})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Particle glow
    ctx.fillStyle = `rgba(255, 200, 100, ${brightness * 0.3})`;
    ctx.beginPath();
    ctx.arc(x, y, size * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add sun sparkles (intense bright spots)
 */
function addSunSparkles(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 3;
    // Bright sparkle core
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Sparkle rays
    for (let ray = 0; ray < 4; ray++) {
      const angle = (ray / 4) * Math.PI * 2;
      const rayLength = size * 4;
      ctx.strokeStyle = 'rgba(255, 255, 200, 0.7)';
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * rayLength, y + Math.sin(angle) * rayLength);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Draw solar-themed border
 */
function drawSolarBorder(ctx, width, height) {
  ctx.save();
  // Sun-inspired border gradient
  const borderGradient = ctx.createLinearGradient(0, 0, width, 0);
  borderGradient.addColorStop(0, '#FFFF00');
  borderGradient.addColorStop(0.3, '#FFD700');
  borderGradient.addColorStop(0.7, '#FF8C00');
  borderGradient.addColorStop(1, '#FF4500');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 8;
  ctx.shadowColor = 'rgba(255, 200, 50, 0.8)';
  ctx.shadowBlur = 25;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner glow border
  ctx.strokeStyle = 'rgba(255, 255, 200, 0.6)';
  ctx.lineWidth = 3;
  ctx.shadowBlur = 15;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Add sun symbols in corners
  addCornerSunSymbols(ctx, width, height);
  ctx.restore();
}

/**
 * Add sun symbols in corners
 */
function addCornerSunSymbols(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  const corners = [
    {
      x: 30,
      y: 30,
    },
    {
      x: width - 30,
      y: 30,
    },
    {
      x: 30,
      y: height - 30,
    },
    {
      x: width - 30,
      y: height - 30,
    },
  ];
  corners.forEach((corner) => {
    // Small sun symbol
    ctx.fillStyle = '#FFD700';
    ctx.beginPath();
    ctx.arc(corner.x, corner.y, 8, 0, Math.PI * 2);
    ctx.fill();
    // Sun rays
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const rayLength = 12;
      ctx.strokeStyle = '#FFD700';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(corner.x, corner.y);
      ctx.lineTo(corner.x + Math.cos(angle) * rayLength, corner.y + Math.sin(angle) * rayLength);
      ctx.stroke();
    }
  });
  ctx.restore();
}

/**
 * Add sun-themed signature
 */
function addSunSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 110;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.fillStyle = 'rgba(255, 255, 200, 0.9)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(255, 200, 50, 0.6)';
  ctx.shadowBlur = 15;
  ctx.fillText(`by ${sunlogoGetBotName()}`, signatureX, signatureY);
  // Small sun symbol next to signature
  ctx.fillStyle = '#FFD700';
  ctx.beginPath();
  ctx.arc(signatureX + 5, signatureY - 8, 4, 0, Math.PI * 2);
  ctx.fill();
  // Sun rays
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    const rayLength = 6;
    ctx.strokeStyle = '#FFD700';
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(signatureX + 5, signatureY - 8);
    ctx.lineTo(
      signatureX + 5 + Math.cos(angle) * rayLength,
      signatureY - 8 + Math.sin(angle) * rayLength,
    );
    ctx.stroke();
  }
  ctx.restore();
}

// Helpers for .tl

const titaniumlogoGetBotName = getBotName;

const titaniumlogoGetFooter = getFooter;

const titaniumlogoAddWatermark = addWatermark;

/**
 * Generate premium titanium metallic logo with anodized effects
 */
async function generateTitaniumLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create sophisticated dark background
  ctx.fillStyle = '#0a0a14';
  ctx.fillRect(0, 0, width, height);
  // Add premium background effects
  drawTitaniumBackground(ctx, width, height);
  // Create realistic titanium gradient (cool gray with subtle color shifts)
  const titaniumGradient = ctx.createLinearGradient(0, 100, 0, 300);
  titaniumGradient.addColorStop(0, '#E8E8E8');
  // Bright titanium
  titaniumGradient.addColorStop(0.15, '#D0D0D0');
  // Light titanium
  titaniumGradient.addColorStop(0.3, '#B0B0B0');
  // Pure titanium
  titaniumGradient.addColorStop(0.45, '#909090');
  // Medium titanium
  titaniumGradient.addColorStop(0.6, '#707070');
  // Dark titanium
  titaniumGradient.addColorStop(0.75, '#505050');
  // Shadow titanium
  titaniumGradient.addColorStop(0.9, '#383838');
  // Deep shadow
  titaniumGradient.addColorStop(1, '#202020');
  // Dark base

  // Main text with premium titanium effect
  ctx.font = 'bold 86px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Create premium 3D titanium effect
  createTitanium3DEffect(ctx, text, width, height, titaniumGradient);
  // Add titanium-specific highlights and anodized effects
  addTitaniumHighlights(ctx, text, width, height);
  // Add anodized color effects
  addAnodizedEffects(ctx, text, width, height);
  // Add premium border
  drawTitaniumBorder(ctx, width, height);
  // Add brushed metal texture
  addBrushedTexture(ctx, width, height);
  // Add June-X signature
  titaniumlogoAddSignature(ctx, width, height);
  titaniumlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Draw premium titanium background
 */
function drawTitaniumBackground(ctx, width, height) {
  // Create deep blue-gray radial gradient
  const radialGradient = ctx.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 1.5,
  );
  radialGradient.addColorStop(0, '#1a1a2e');
  radialGradient.addColorStop(0.4, '#0f0f23');
  radialGradient.addColorStop(0.8, '#050514');
  radialGradient.addColorStop(1, '#000005');
  ctx.fillStyle = radialGradient;
  ctx.fillRect(0, 0, width, height);
  // Add subtle geometric pattern (aerospace inspired)
  ctx.strokeStyle = 'rgba(80, 100, 120, 0.1)';
  ctx.lineWidth = 1;
  // Hexagonal grid pattern (common in aerospace)
  const hexSize = 30;
  for (let x = -hexSize; x < width + hexSize; x += hexSize * 1.5) {
    for (let y = -hexSize; y < height + hexSize; y += hexSize * Math.sqrt(3)) {
      titaniumlogoDrawHexagon(
        ctx,
        x + (y % (hexSize * Math.sqrt(3)) > (hexSize * Math.sqrt(3)) / 2 ? hexSize * 0.75 : 0),
        y,
        hexSize,
      );
    }
  }
  // Add corner precision markers
  drawPrecisionCorners(ctx, width, height);
}

/**
 * Draw hexagon for aerospace pattern
 */
function titaniumlogoDrawHexagon(ctx, x, y, size) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const hexX = x + size * Math.cos(angle);
    const hexY = y + size * Math.sin(angle);
    if (i === 0) {
      ctx.moveTo(hexX, hexY);
    } else {
      ctx.lineTo(hexX, hexY);
    }
  }
  ctx.closePath();
  ctx.stroke();
}

/**
 * Create premium 3D titanium effect
 */
function createTitanium3DEffect(ctx, text, width, height, titaniumGradient) {
  const centerX = width / 2;
  const centerY = height / 2;
  const depth = 10;
  // Precise shadow layers for aerospace precision
  for (let i = depth; i > 0; i--) {
    const offset = i * 1.2;
    const alpha = 0.06 + (i / depth) * 0.2;
    ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
    ctx.fillText(text.toUpperCase(), centerX + offset, centerY + offset);
  }
  // Main titanium text with inner precision
  ctx.shadowColor = 'rgba(100, 120, 140, 0.3)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = titaniumGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  // Precision edge bevel
  ctx.strokeStyle = 'rgba(180, 200, 220, 0.4)';
  ctx.lineWidth = 1.2;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
}

/**
 * Add titanium-specific highlights (cool, precise reflections)
 */
function addTitaniumHighlights(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  // Primary highlight (cool, precise)
  const primaryHighlight = ctx.createLinearGradient(
    centerX - 250,
    centerY - 60,
    centerX + 250,
    centerY - 15,
  );
  primaryHighlight.addColorStop(0, 'rgba(240, 240, 255, 0)');
  primaryHighlight.addColorStop(0.3, 'rgba(240, 240, 255, 0.8)');
  primaryHighlight.addColorStop(0.5, 'rgba(255, 255, 255, 0.9)');
  primaryHighlight.addColorStop(0.7, 'rgba(240, 240, 255, 0.7)');
  primaryHighlight.addColorStop(1, 'rgba(240, 240, 255, 0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = primaryHighlight;
  ctx.font = 'bold 86px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY - 2);
  // Reset for specular highlights
  ctx.globalCompositeOperation = 'source-over';
  // Add precise reflection points
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  const reflectionPoints = [
    {
      x: -0.35,
      y: -0.35,
      size: 4,
      alpha: 0.9,
    },
    {
      x: -0.18,
      y: -0.42,
      size: 5,
      alpha: 0.95,
    },
    {
      x: 0,
      y: -0.38,
      size: 4,
      alpha: 0.9,
    },
    {
      x: 0.18,
      y: -0.42,
      size: 5,
      alpha: 0.95,
    },
    {
      x: 0.35,
      y: -0.35,
      size: 4,
      alpha: 0.9,
    },
  ];
  reflectionPoints.forEach((point) => {
    const x = centerX + (point.x * textWidth) / 2;
    const y = centerY + point.y * 48;
    ctx.fillStyle = `rgba(255, 255, 255, ${point.alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, point.size, 0, Math.PI * 2);
    ctx.fill();
    // Add precise bloom to highlights
    ctx.shadowColor = 'rgba(200, 220, 255, 0.6)';
    ctx.shadowBlur = 8;
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add anodized color effects (titanium can be anodized to various colors)
 */
function addAnodizedEffects(ctx, text, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  // Blue-purple anodized effect (common for titanium)
  const anodizedGradient = ctx.createLinearGradient(
    centerX - 200,
    centerY + 20,
    centerX + 200,
    centerY - 30,
  );
  anodizedGradient.addColorStop(0, 'rgba(100, 150, 255, 0.2)');
  // Blue
  anodizedGradient.addColorStop(0.5, 'rgba(150, 100, 255, 0.25)');
  // Purple
  anodizedGradient.addColorStop(1, 'rgba(100, 200, 255, 0.2)');
  // Light blue

  ctx.fillStyle = anodizedGradient;
  ctx.font = 'bold 86px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Add rainbow anodized spots
  ctx.globalCompositeOperation = 'screen';
  const textWidth = ctx.measureText(text.toUpperCase()).width;
  const anodizedSpots = [
    {
      x: -0.25,
      y: 0.15,
      size: 6,
      color: 'rgba(255, 100, 100, 0.3)',
    },
    // Red
    {
      x: -0.1,
      y: 0.25,
      size: 5,
      color: 'rgba(255, 200, 100, 0.25)',
    },
    // Gold
    {
      x: 0.1,
      y: 0.15,
      size: 7,
      color: 'rgba(100, 255, 100, 0.35)',
    },
    // Green
    {
      x: 0.25,
      y: 0.25,
      size: 4,
      color: 'rgba(100, 200, 255, 0.3)',
    },
  ];
  anodizedSpots.forEach((spot) => {
    const x = centerX + (spot.x * textWidth) / 2;
    const y = centerY + spot.y * 35;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, spot.size * 2);
    gradient.addColorStop(0, spot.color);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, spot.size * 2, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Draw premium titanium border
 */
function drawTitaniumBorder(ctx, width, height) {
  // Outer titanium border with precise gradient
  const titaniumBorder = ctx.createLinearGradient(0, 0, width, height);
  titaniumBorder.addColorStop(0, '#E8E8E8');
  titaniumBorder.addColorStop(0.25, '#C8C8C8');
  titaniumBorder.addColorStop(0.5, '#A8A8A8');
  titaniumBorder.addColorStop(0.75, '#C8C8C8');
  titaniumBorder.addColorStop(1, '#E8E8E8');
  ctx.strokeStyle = titaniumBorder;
  ctx.lineWidth = 7;
  ctx.shadowColor = 'rgba(100, 120, 140, 0.4)';
  ctx.shadowBlur = 18;
  ctx.strokeRect(16, 16, width - 32, height - 32);
  // Middle precision line
  ctx.strokeStyle = 'rgba(180, 200, 220, 0.5)';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  ctx.strokeRect(28, 28, width - 56, height - 56);
  // Inner anodized line
  ctx.strokeStyle = 'rgba(100, 150, 255, 0.3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(36, 36, width - 72, height - 72);
  // Add aerospace fasteners
  drawAerospaceFasteners(ctx, width, height);
}

/**
 * Draw aerospace-style fasteners
 */
function drawAerospaceFasteners(ctx, width, height) {
  ctx.fillStyle = '#B0B0B0';
  const fastenerPositions = [
    {
      x: 35,
      y: 35,
    },
    {
      x: width - 35,
      y: 35,
    },
    {
      x: 35,
      y: height - 35,
    },
    {
      x: width - 35,
      y: height - 35,
    },
    {
      x: width / 2,
      y: 35,
    },
    {
      x: width / 2,
      y: height - 35,
    },
    {
      x: 35,
      y: height / 2,
    },
    {
      x: width - 35,
      y: height / 2,
    },
  ];
  fastenerPositions.forEach((pos) => {
    // Fastener base (hex shape for aerospace look)
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(Math.PI / 6);
    // 30 degrees for hex

    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      const hexX = 4 * Math.cos(angle);
      const hexY = 4 * Math.sin(angle);
      if (i === 0) {
        ctx.moveTo(hexX, hexY);
      } else {
        ctx.lineTo(hexX, hexY);
      }
    }
    ctx.closePath();
    ctx.fill();
    // Fastener center
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.beginPath();
    ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#B0B0B0';
  });
}

/**
 * Add brushed metal texture (common for titanium finishes)
 */
function addBrushedTexture(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.15;
  // Brushed lines (horizontal for aerospace finish)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 0.8;
  for (let y = 0; y < height; y += 2) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  // Add machining marks
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const length = 5 + Math.random() * 15;
    ctx.strokeStyle = 'rgba(150, 150, 150, 0.4)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + length, y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw precision corner markers
 */
function drawPrecisionCorners(ctx, width, height) {
  ctx.strokeStyle = 'rgba(120, 140, 160, 0.4)';
  ctx.lineWidth = 2;
  const cornerSize = 20;
  const markerLength = 8;
  // Top-left corner
  ctx.beginPath();
  ctx.moveTo(25, 25 + cornerSize);
  ctx.lineTo(25, 25 + markerLength);
  ctx.moveTo(25, 25);
  ctx.lineTo(25 + markerLength, 25);
  ctx.stroke();
  // Top-right corner
  ctx.beginPath();
  ctx.moveTo(width - 25, 25 + cornerSize);
  ctx.lineTo(width - 25, 25 + markerLength);
  ctx.moveTo(width - 25, 25);
  ctx.lineTo(width - 25 - markerLength, 25);
  ctx.stroke();
  // Bottom-left corner
  ctx.beginPath();
  ctx.moveTo(25, height - 25 - cornerSize);
  ctx.lineTo(25, height - 25 - markerLength);
  ctx.moveTo(25, height - 25);
  ctx.lineTo(25 + markerLength, height - 25);
  ctx.stroke();
  // Bottom-right corner
  ctx.beginPath();
  ctx.moveTo(width - 25, height - 25 - cornerSize);
  ctx.lineTo(width - 25, height - 25 - markerLength);
  ctx.moveTo(width - 25, height - 25);
  ctx.lineTo(width - 25 - markerLength, height - 25);
  ctx.stroke();
}

/**
 * Add June-X signature
 */
function titaniumlogoAddSignature(ctx, width, height) {
  ctx.save();
  // Position signature at bottom right
  const signatureX = width - 120;
  const signatureY = height - 20;
  // Signature style - small, italic, premium look
  ctx.font = 'italic 12px "Arial"';
  ctx.fillStyle = 'rgba(160, 180, 200, 0.7)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  // Add signature
  ctx.fillText(`by ${titaniumlogoGetBotName()}`, signatureX, signatureY);
  // Add subtle precision underline
  ctx.strokeStyle = 'rgba(160, 180, 200, 0.4)';
  ctx.lineWidth = 0.5;
  const textWidth = ctx.measureText(`by ${titaniumlogoGetBotName()}`).width;
  ctx.beginPath();
  ctx.moveTo(signatureX - textWidth, signatureY + 2);
  ctx.lineTo(signatureX, signatureY + 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Alternative: Simple titanium logo
 */

// Helpers for .wl

const wizardlogoGetBotName = getBotName;

const wizardlogoGetFooter = getFooter;

const wizardlogoAddWatermark = addWatermark;

/**
 * Generate magical wizard logo with spellcasting effects
 */
async function generateWizardLogo(text) {
  const width = 800;
  const height = 400;
  const canvas = getCreateCanvas()(width, height);
  const ctx = canvas.getContext('2d');
  // Create mystical background
  createWizardBackground(ctx, width, height);
  // Draw wizard character
  const wizardX = width * 0.75;
  const wizardY = height * 0.55;
  drawWizardCharacter(ctx, wizardX, wizardY);
  // Add magical staff
  addMagicStaff(ctx, wizardX, wizardY);
  // Add spellcasting effects
  addSpellCast(ctx, wizardX, wizardY);
  addMagicCircles(ctx, wizardX, wizardY);
  // Create arcane text
  drawArcaneText(ctx, text, width, height);
  // Add magical particles and runes
  addMagicParticles(ctx, width, height);
  wizardlogoAddFloatingRunes(ctx, width, height);
  // Add mystical elements
  addMysticalOrbs(ctx, width, height);
  addSpellTrails(ctx, width, height);
  // Add border and signature
  drawArcaneBorder(ctx, width, height);
  addWizardSignature(ctx, width, height);
  wizardlogoAddWatermark(ctx, width, height);
  return canvas.toBuffer('image/png');
}

/**
 * Create mystical wizard background
 */
function createWizardBackground(ctx, width, height) {
  // Deep mystical gradient
  const backgroundGradient = ctx.createLinearGradient(0, 0, 0, height);
  backgroundGradient.addColorStop(0, '#0a0020');
  // Deep blue-purple
  backgroundGradient.addColorStop(0.3, '#1a0040');
  // Royal purple
  backgroundGradient.addColorStop(0.6, '#2d1b4e');
  // Magenta purple
  backgroundGradient.addColorStop(1, '#0a0020');
  // Deep blue-purple

  ctx.fillStyle = backgroundGradient;
  ctx.fillRect(0, 0, width, height);
  // Add starfield
  addStarfield(ctx, width, height);
  // Add ancient library elements
  addLibraryElements(ctx, width, height);
}

/**
 * Add magical starfield
 */
function addStarfield(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.8;
  // Bright stars
  for (let i = 0; i < 150; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 2;
    const brightness = 0.5 + Math.random() * 0.5;
    ctx.fillStyle = `rgba(255, 255, 255, ${brightness})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  // Magical colored stars
  for (let i = 0; i < 50; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 3;
    const hue = 240 + Math.random() * 120;
    // Blue to purple range

    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.8)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Star glow
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.3)`;
    ctx.beginPath();
    ctx.arc(x, y, size * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add library elements (books, scrolls)
 */
function addLibraryElements(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.3;
  // Books on shelves
  for (let i = 0; i < 8; i++) {
    const bookX = width * 0.1 + i * 25;
    const bookY = height * 0.8;
    const bookHeight = 30 + Math.random() * 20;
    const bookWidth = 15;
    const bookColor = `hsl(${Math.random() * 360}, 50%, 40%)`;
    ctx.fillStyle = bookColor;
    ctx.fillRect(bookX, bookY - bookHeight, bookWidth, bookHeight);
    // Book spine details
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bookX, bookY - bookHeight, bookWidth, bookHeight);
    // Book pages
    ctx.strokeStyle = 'rgba(200, 200, 150, 0.6)';
    ctx.beginPath();
    ctx.moveTo(bookX, bookY - bookHeight + 5);
    ctx.lineTo(bookX + bookWidth, bookY - bookHeight + 5);
    ctx.stroke();
  }
  // Floating scroll
  const scrollX = width * 0.85;
  const scrollY = height * 0.3;
  ctx.fillStyle = 'rgba(210, 180, 140, 0.6)';
  ctx.fillRect(scrollX - 20, scrollY - 5, 40, 10);
  // Scroll ends
  ctx.fillStyle = 'rgba(139, 69, 19, 0.8)';
  ctx.beginPath();
  ctx.ellipse(scrollX - 20, scrollY, 3, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(scrollX + 20, scrollY, 3, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw wizard character
 */
function drawWizardCharacter(ctx, centerX, centerY) {
  ctx.save();
  // Wizard robe
  const robeGradient = ctx.createLinearGradient(centerX, centerY - 40, centerX, centerY + 40);
  robeGradient.addColorStop(0, '#2d1b4e');
  // Deep purple
  robeGradient.addColorStop(0.5, '#4a2c7a');
  // Medium purple
  robeGradient.addColorStop(1, '#2d1b4e');
  // Deep purple

  // Robe body
  ctx.fillStyle = robeGradient;
  ctx.beginPath();
  ctx.moveTo(centerX - 25, centerY - 20);
  ctx.bezierCurveTo(
    centerX - 30,
    centerY + 30,
    centerX + 30,
    centerY + 30,
    centerX + 25,
    centerY - 20,
  );
  ctx.fill();
  // Wizard head
  ctx.fillStyle = 'rgba(210, 180, 140, 0.9)';
  ctx.beginPath();
  ctx.arc(centerX, centerY - 30, 15, 0, Math.PI * 2);
  ctx.fill();
  // Wizard beard
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.beginPath();
  ctx.moveTo(centerX - 12, centerY - 25);
  ctx.bezierCurveTo(
    centerX - 15,
    centerY - 15,
    centerX + 15,
    centerY - 15,
    centerX + 12,
    centerY - 25,
  );
  ctx.bezierCurveTo(
    centerX + 8,
    centerY - 10,
    centerX - 8,
    centerY - 10,
    centerX - 12,
    centerY - 25,
  );
  ctx.fill();
  // Wizard hat
  drawWizardHat(ctx, centerX, centerY - 45);
  // Wizard hands
  ctx.fillStyle = 'rgba(210, 180, 140, 0.9)';
  ctx.beginPath();
  ctx.arc(centerX - 30, centerY, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(centerX + 30, centerY, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw wizard hat
 */
function drawWizardHat(ctx, centerX, centerY) {
  // Hat brim
  ctx.fillStyle = '#2d1b4e';
  ctx.beginPath();
  ctx.ellipse(centerX, centerY + 5, 25, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Hat cone
  const hatGradient = ctx.createLinearGradient(centerX, centerY - 40, centerX, centerY + 5);
  hatGradient.addColorStop(0, '#4a2c7a');
  hatGradient.addColorStop(1, '#2d1b4e');
  ctx.fillStyle = hatGradient;
  ctx.beginPath();
  ctx.moveTo(centerX - 20, centerY + 5);
  ctx.lineTo(centerX, centerY - 40);
  ctx.lineTo(centerX + 20, centerY + 5);
  ctx.closePath();
  ctx.fill();
  // Hat stars
  ctx.fillStyle = 'rgba(255, 255, 200, 0.8)';
  for (let i = 0; i < 3; i++) {
    const starX = centerX - 10 + i * 10;
    const starY = centerY - 20 + i * 5;
    ctx.beginPath();
    ctx.arc(starX, starY, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Add magical staff
 */
function addMagicStaff(ctx, wizardX, wizardY) {
  ctx.save();
  // Staff shaft
  const staffGradient = ctx.createLinearGradient(
    wizardX - 50,
    wizardY - 10,
    wizardX - 50,
    wizardY + 30,
  );
  staffGradient.addColorStop(0, '#8B4513');
  // Saddle brown
  staffGradient.addColorStop(1, '#654321');
  // Dark brown

  ctx.strokeStyle = staffGradient;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(wizardX - 50, wizardY - 10);
  ctx.lineTo(wizardX - 50, wizardY + 30);
  ctx.stroke();
  // Staff crystal
  const crystalGradient = ctx.createRadialGradient(
    wizardX - 50,
    wizardY - 15,
    0,
    wizardX - 50,
    wizardY - 15,
    12,
  );
  crystalGradient.addColorStop(0, 'rgba(100, 200, 255, 0.9)');
  crystalGradient.addColorStop(0.7, 'rgba(50, 100, 200, 0.6)');
  crystalGradient.addColorStop(1, 'rgba(0, 50, 150, 0.3)');
  ctx.fillStyle = crystalGradient;
  ctx.beginPath();
  ctx.moveTo(wizardX - 50, wizardY - 25);
  ctx.lineTo(wizardX - 40, wizardY - 15);
  ctx.lineTo(wizardX - 50, wizardY - 5);
  ctx.lineTo(wizardX - 60, wizardY - 15);
  ctx.closePath();
  ctx.fill();
  // Crystal glow
  ctx.fillStyle = 'rgba(100, 200, 255, 0.3)';
  ctx.beginPath();
  ctx.arc(wizardX - 50, wizardY - 15, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Add spell casting effects
 */
function addSpellCast(ctx, wizardX, wizardY) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Spell beam from staff
  const spellGradient = ctx.createLinearGradient(
    wizardX - 50,
    wizardY - 15,
    wizardX - 150,
    wizardY - 15,
  );
  spellGradient.addColorStop(0, 'rgba(100, 200, 255, 0.9)');
  spellGradient.addColorStop(0.5, 'rgba(150, 100, 255, 0.6)');
  spellGradient.addColorStop(1, 'rgba(200, 50, 255, 0.3)');
  ctx.strokeStyle = spellGradient;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(wizardX - 50, wizardY - 15);
  ctx.lineTo(wizardX - 150, wizardY - 15);
  ctx.stroke();
  // Spell glow
  ctx.strokeStyle = 'rgba(150, 200, 255, 0.4)';
  ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.moveTo(wizardX - 50, wizardY - 15);
  ctx.lineTo(wizardX - 150, wizardY - 15);
  ctx.stroke();
  // Spell impact at end
  const impactGradient = ctx.createRadialGradient(
    wizardX - 150,
    wizardY - 15,
    0,
    wizardX - 150,
    wizardY - 15,
    30,
  );
  impactGradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
  impactGradient.addColorStop(0.5, 'rgba(150, 200, 255, 0.5)');
  impactGradient.addColorStop(1, 'transparent');
  ctx.fillStyle = impactGradient;
  ctx.beginPath();
  ctx.arc(wizardX - 150, wizardY - 15, 30, 0, Math.PI * 2);
  ctx.fill();
  // Spell particles along beam
  for (let i = 0; i < 15; i++) {
    const progress = Math.random();
    const particleX = wizardX - 50 - progress * 100;
    const particleY = wizardY - 15 + (Math.random() - 0.5) * 20;
    const particleSize = 1 + Math.random() * 3;
    const hue = 200 + Math.random() * 160;
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.8)`;
    ctx.beginPath();
    ctx.arc(particleX, particleY, particleSize, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add magical circles around wizard
 */
function addMagicCircles(ctx, centerX, centerY) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  // Concentric magic circles
  const circleColors = ['#64C8FF', '#9664FF', '#FF64C8'];
  circleColors.forEach((color, index) => {
    const radius = 60 + index * 20;
    const lineWidth = 3 - index;
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.stroke();
    // Remove dash for next circle
    ctx.setLineDash([]);
  });
  // Rotating runes around circles
  addCircleRunes(ctx, centerX, centerY);
  ctx.restore();
}

/**
 * Add rotating runes around magic circles
 */
function addCircleRunes(ctx, centerX, centerY) {
  ctx.save();
  ctx.globalAlpha = 0.8;
  const runeCount = 8;
  const radius = 80;
  for (let i = 0; i < runeCount; i++) {
    const angle = (i / runeCount) * Math.PI * 2;
    const runeX = centerX + Math.cos(angle) * radius;
    const runeY = centerY + Math.sin(angle) * radius;
    ctx.fillStyle = 'rgba(100, 200, 255, 0.9)';
    ctx.font = 'bold 16px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Simple rune symbols (using asterisk as placeholder)
    ctx.fillText('*', runeX, runeY);
    // Rune glow
    ctx.fillStyle = 'rgba(100, 200, 255, 0.3)';
    ctx.beginPath();
    ctx.arc(runeX, runeY, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw arcane text with magical effects
 */
function drawArcaneText(ctx, text, width, height) {
  const centerX = width * 0.35;
  const centerY = height * 0.6;
  ctx.save();
  // Text magical glow
  ctx.shadowColor = 'rgba(100, 200, 255, 0.8)';
  ctx.shadowBlur = 30;
  // Arcane text gradient
  const textGradient = ctx.createLinearGradient(
    centerX - 100,
    centerY - 50,
    centerX + 100,
    centerY + 50,
  );
  textGradient.addColorStop(0, '#64C8FF');
  // Light blue
  textGradient.addColorStop(0.3, '#9664FF');
  // Purple
  textGradient.addColorStop(0.7, '#FF64C8');
  // Pink
  textGradient.addColorStop(1, '#64C8FF');
  // Light blue

  ctx.font = 'bold 68px "Arial"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textGradient;
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Inner text glow
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.fillText(text.toUpperCase(), centerX, centerY);
  // Text outline
  ctx.strokeStyle = 'rgba(200, 230, 255, 0.8)';
  ctx.lineWidth = 2;
  ctx.strokeText(text.toUpperCase(), centerX, centerY);
  // Add runic patterns to text
  addTextRunes(ctx, text, centerX, centerY);
  ctx.restore();
}

/**
 * Add runic patterns to text
 */
function addTextRunes(ctx, text, centerX, centerY) {
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.3;
  const metrics = ctx.measureText(text.toUpperCase());
  const textWidth = metrics.width;
  const textHeight = 68;
  // Add glowing dots (like magical energy points)
  for (let i = 0; i < 20; i++) {
    const dotX = centerX - textWidth / 2 + Math.random() * textWidth;
    const dotY = centerY - textHeight / 2 + Math.random() * textHeight;
    const dotSize = 1 + Math.random() * 3;
    const hue = 200 + Math.random() * 160;
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.7)`;
    ctx.beginPath();
    ctx.arc(dotX, dotY, dotSize, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add magical particles floating around
 */
function addMagicParticles(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Large magical orbs
  for (let i = 0; i < 15; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 4 + Math.random() * 8;
    const hue = 200 + Math.random() * 160;
    const particleGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
    particleGradient.addColorStop(0, `hsla(${hue}, 100%, 80%, 0.9)`);
    particleGradient.addColorStop(1, `hsla(${hue}, 100%, 60%, 0.3)`);
    ctx.fillStyle = particleGradient;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    // Particle trail
    const trailLength = 5 + Math.random() * 15;
    const trailAngle = Math.random() * Math.PI * 2;
    ctx.strokeStyle = `hsla(${hue}, 100%, 70%, 0.5)`;
    ctx.lineWidth = size * 0.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(trailAngle) * trailLength, y + Math.sin(trailAngle) * trailLength);
    ctx.stroke();
  }
  // Small sparkles
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 1 + Math.random() * 2;
    const hue = 200 + Math.random() * 160;
    ctx.fillStyle = `hsla(${hue}, 100%, 80%, 0.9)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add floating runes in background
 */
function wizardlogoAddFloatingRunes(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.6;
  const runeSymbols = ['*', '+', '○', '□', '△'];
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = 8 + Math.random() * 6;
    const hue = 200 + Math.random() * 160;
    const symbol = runeSymbols[Math.floor(Math.random() * runeSymbols.length)];
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.8)`;
    ctx.font = `bold ${size}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, x, y);
    // Rune glow
    ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.3)`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Add mystical orbs of power
 */
function addMysticalOrbs(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.4;
  const orbs = [
    {
      x: width * 0.2,
      y: height * 0.3,
      size: 40,
      color: [100, 200, 255],
    },
    {
      x: width * 0.8,
      y: height * 0.4,
      size: 35,
      color: [150, 100, 255],
    },
    {
      x: width * 0.3,
      y: height * 0.7,
      size: 45,
      color: [255, 100, 200],
    },
  ];
  orbs.forEach((orb) => {
    const [r, g, b] = orb.color;
    const gradient = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.size);
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.7)`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, orb.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Add spell trails in background
 */
function addSpellTrails(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.2;
  for (let i = 0; i < 5; i++) {
    const startX = Math.random() * width;
    const startY = height + 20;
    const endX = startX + (Math.random() - 0.5) * 100;
    const endY = Math.random() * height * 0.5;
    const hue = 200 + Math.random() * 160;
    const trailGradient = ctx.createLinearGradient(startX, startY, endX, endY);
    trailGradient.addColorStop(0, `hsla(${hue}, 100%, 70%, 0.6)`);
    trailGradient.addColorStop(1, `hsla(${hue}, 100%, 50%, 0.2)`);
    ctx.strokeStyle = trailGradient;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw arcane border
 */
function drawArcaneBorder(ctx, width, height) {
  ctx.save();
  // Magical border gradient
  const borderGradient = ctx.createLinearGradient(0, 0, width, 0);
  borderGradient.addColorStop(0, '#64C8FF');
  borderGradient.addColorStop(0.3, '#9664FF');
  borderGradient.addColorStop(0.5, '#FF64C8');
  borderGradient.addColorStop(0.7, '#9664FF');
  borderGradient.addColorStop(1, '#64C8FF');
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 10;
  ctx.shadowColor = 'rgba(100, 200, 255, 0.6)';
  ctx.shadowBlur = 20;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  // Inner magical border
  ctx.strokeStyle = 'rgba(200, 230, 255, 0.6)';
  ctx.lineWidth = 3;
  ctx.shadowBlur = 15;
  ctx.strokeRect(20, 20, width - 40, height - 40);
  // Add runic corner accents
  addRunicCorners(ctx, width, height);
  ctx.restore();
}

/**
 * Add runic corner accents
 */
function addRunicCorners(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.7;
  const corners = [
    {
      x: 30,
      y: 30,
    },
    {
      x: width - 30,
      y: 30,
    },
    {
      x: 30,
      y: height - 30,
    },
    {
      x: width - 30,
      y: height - 30,
    },
  ];
  corners.forEach((corner) => {
    // Runic circle
    ctx.strokeStyle = 'rgba(100, 200, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(corner.x, corner.y, 8, 0, Math.PI * 2);
    ctx.stroke();
    // Runic cross
    ctx.beginPath();
    ctx.moveTo(corner.x - 5, corner.y);
    ctx.lineTo(corner.x + 5, corner.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(corner.x, corner.y - 5);
    ctx.lineTo(corner.x, corner.y + 5);
    ctx.stroke();
  });
  ctx.restore();
}

/**
 * Add wizard-themed signature
 */
function addWizardSignature(ctx, width, height) {
  ctx.save();
  const signatureX = width - 110;
  const signatureY = height - 25;
  ctx.font = 'italic 14px "Arial"';
  ctx.fillStyle = 'rgba(200, 230, 255, 0.9)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(100, 200, 255, 0.6)';
  ctx.shadowBlur = 10;
  ctx.fillText(`by ${wizardlogoGetBotName()}`, signatureX, signatureY);
  // Small magic rune next to signature
  ctx.fillStyle = 'rgba(100, 200, 255, 0.8)';
  ctx.font = 'bold 12px Arial';
  ctx.fillText('*', signatureX + 5, signatureY - 8);
  // Rune glow
  ctx.fillStyle = 'rgba(100, 200, 255, 0.3)';
  ctx.beginPath();
  ctx.arc(signatureX + 5, signatureY - 8, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// design commands

const commands = [
  // ---- .aqualogo (aql) ----
  {
    name: 'aqualogo',
    aliases: ['aql', 'aquatext', 'logoaqua'],
    description: 'Make an aqua text logo',
    usage: '.aqualogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🌊 *AQUA LOGO*\n\n*aqualogo*\naqualogo <text>\n\n*Example:*\naqualogo OCEAN\naqualogo WATER\naqualogo MARINE\n\n${getFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate aqua logo
        const logoBuffer = await generateAquaLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🌊 *Aqua Logo Generated!*\nText: ${text}\n\n_Created by ${getBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [AQUALOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .bloodlogo (bl) ----
  {
    name: 'bloodlogo',
    aliases: ['bl', 'bloodtext', 'logoblood'],
    description: 'Make a blood text logo',
    usage: '.bloodlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🩸 *BLOOD LOGO*\n\n*bloodlogo*\nbloodlogo <text>\n\n*Example:*\nbloodlogo BLOOD\nbloodlogo GORE\nbloodlogo HORROR\n\n${bloodlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate blood logo
        const logoBuffer = await generateAdvancedBloodLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🩸 *Advanced Blood Logo Generated!*\nText: ${text}\n\n_Created by ${bloodlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [BLOODLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .bronzelogo (brl) ----
  {
    name: 'bronzelogo',
    aliases: ['brl', 'bronzetext', 'logobronze'],
    description: 'Make a bronze text logo',
    usage: '.bronzelogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🟫 *BRONZE LOGO*\n\n*bronzelogo*\nbronzelogo <text>\n\n*Example:*\nbronzelogo WOLF\nbronzelogo BRONZE\nbronzelogo ANCIENT\n\n${bronzelogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 15) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 15 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate bronze logo
        const logoBuffer = await generateBronzeLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🟫 *Bronze Logo Generated!*\nText: ${text}\n\n_Created by ${bronzelogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [BRONZELOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .chromelogo (chl) ----
  {
    name: 'chromelogo',
    aliases: ['chl', 'chrometext', 'logochrome'],
    description: 'Make a chrome text logo',
    usage: '.chromelogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `✨ *CHROME LOGO*\n\n*chromelogo*\nchromelogo <text>\n\n*Example:*\nchromelogo WOLF\nchromelogo CHROME\nchromelogo SHINE\n\n${chromelogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 15) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 15 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate chrome logo
        const logoBuffer = await generateChromeLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `✨ *Chrome Logo Generated!*\nText: ${text}\n\n_Created by ${chromelogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [CHROMELOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .copperlogo (col) ----
  {
    name: 'copperlogo',
    aliases: ['col', 'coppertext', 'logocopper'],
    description: 'Make a copper text logo',
    usage: '.copperlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🟠 *COPPER LOGO*\n\n*copperlogo*\ncopperlogo <text>\n\n*Example:*\ncopperlogo WOLF\ncopperlogo COPPER\ncopperlogo WARM\n\n${copperlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 15) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 15 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate copper logo
        const logoBuffer = await generateCopperLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🟠 *Copper Logo Generated!*\nText: ${text}\n\n_Created by ${copperlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [COPPERLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .crystallogo (crl) ----
  {
    name: 'crystallogo',
    aliases: ['crl', 'crystaltext', 'logocrystal'],
    description: 'Make a crystal text logo',
    usage: '.crystallogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `💎 *CRYSTAL LOGO*\n\n*crystallogo*\ncrystallogo <text>\n\n*Example:*\ncrystallogo CRYSTAL\ncrystallogo GEM\ncrystallogo DIAMOND\n\n${crystallogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate crystal logo
        const logoBuffer = await generateCrystalLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `💎 *Crystal Logo Generated!*\nText: ${text}\n\n_Created by ${crystallogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [CRYSTALLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .darkmagiclogo (dml) ----
  {
    name: 'darkmagiclogo',
    aliases: ['dml', 'darkmagictext', 'logodarkmagic'],
    description: 'Make a dark magic text logo',
    usage: '.darkmagiclogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🔮 *DARK MAGIC LOGO*\n\n*darkmagiclogo*\ndarkmagiclogo <text>\n\n*Example:*\ndarkmagiclogo SHADOW\ndarkmagiclogo VOID\ndarkmagiclogo CURSED\n\n${darkmagiclogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate dark magic logo
        const logoBuffer = await generateDarkMagicLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🔮 *Dark Magic Logo Generated!*\nText: ${text}\n\n_Created by ${darkmagiclogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [DARKMAGICLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .diamondlogo (dl) ----
  {
    name: 'diamondlogo',
    aliases: ['dl', 'diamondtext', 'logodiamond'],
    description: 'Make a diamond text logo',
    usage: '.diamondlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `💎 *DIAMOND LOGO*\n\n*diamondlogo*\ndiamondlogo <text>\n\n*Example:*\ndiamondlogo WOLF\ndiamondlogo DIAMOND\ndiamondlogo CRYSTAL\n\n${diamondlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 12) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 12 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate diamond logo
        const logoBuffer = await generateDiamondLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `💎 *Diamond Logo Generated!*\nText: ${text}\n\n_Created by ${diamondlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [DIAMONDLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .dragonlogo (drl) ----
  {
    name: 'dragonlogo',
    aliases: ['drl', 'dragontext', 'logodragon'],
    description: 'Make a dragon text logo',
    usage: '.dragonlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🐉 *DRAGON LOGO*\n\n*dragonlogo*\ndragonlogo <text>\n\n*Example:*\ndragonlogo DRAGON\ndragonlogo FIRE\ndragonlogo WYVERN\n\n${dragonlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate dragon logo
        const logoBuffer = await generateDragonLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🐉 *Dragon Logo Generated!*\nText: ${text}\n\n_Created by ${dragonlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [DRAGONLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .firelogo (fl) ----
  {
    name: 'firelogo',
    aliases: ['fl', 'firetext', 'logofire'],
    description: 'Make a fire text logo',
    usage: '.firelogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (!args.length) {
          await sock.sendMessage(
            jid,
            {
              text: `🔥 *Fire Logo*\nUsage: ${database.getBotSetting('prefix')}firelogo <text>\nExample:\n${database.getBotSetting('prefix')}firelogo WOLF`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 15) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ Text too long! Maximum 15 characters.\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate logo
        const logoBuffer = await generateFireLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🔥 *Fire Logo Generated!*\nText: ${text}\n\n_Created by ${firelogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (err) {
        console.error('❌ [FIRELOGO] ERROR:', err);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ Error creating fire logo: ${err.message}\nTry again with shorter text.`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .glowlogo (gl) ----
  {
    name: 'glowlogo',
    aliases: ['gl', 'glowtext', 'logoglow'],
    description: 'Make a glow text logo',
    usage: '.glowlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `✨ *GLOW LOGO*\n\n*glowlogo*\nglowlogo <text>\n\n*Example:*\nglowlogo WOLF\nglowlogo GLOW\nglowlogo LIGHT\n\n${glowlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 12) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 12 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate glow logo
        const logoBuffer = await generateGlowLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `✨ *Glow Logo Generated!*\nText: ${text}\n\n_Created by ${glowlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [GLOWLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .goldlogo (gol) ----
  {
    name: 'goldlogo',
    aliases: ['gol', 'goldstyle', 'goldname'],
    description: 'Make a gold text logo',
    usage: '.goldlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `💰 *GOLD LOGO*\n\n*goldlogo*\n${database.getBotSetting('prefix')}goldlogo <text>\n\n*Example:*\n${database.getBotSetting('prefix')}goldlogo WOLF\n${database.getBotSetting('prefix')}goldlogo ROYAL\n${database.getBotSetting('prefix')}goldlogo LUXURY\n\n${goldlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 15) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 15 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate gold logo locally
        const logoBuffer = await generateGoldLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `💰 *Gold Logo Generated!*\nText: ${text}\n\n_Created by ${goldlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [GOLDLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .gradientlogo (grl) ----
  {
    name: 'gradientlogo',
    aliases: ['grl', 'logogradient', 'gradientfx'],
    description: 'Make a gradient text logo',
    usage: '.gradientlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🌈 *GRADIENT LOGO*\n\n*gradientlogo*\ngradientlogo <text>\n\n*Example:*\ngradientlogo WOLF\ngradientlogo GRADIENT\ngradientlogo COLORFUL\n\n${gradientlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 15) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 15 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate gradient logo locally
        const logoBuffer = await generateGradientLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🌈 *Gradient Logo Generated!*\nText: ${text}\n\n_Created by ${gradientlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [GRADIENTLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .iceglowlogo (igl) ----
  {
    name: 'iceglowlogo',
    aliases: ['igl', 'iceglowtext', 'logoiceglow'],
    description: 'Make an ice glow text logo',
    usage: '.iceglowlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `💠 *ICE GLOW LOGO*\n\n*iceglowlogo*\niceglowlogo <text>\n\n*Example:*\niceglowlogo WOLF\niceglowlogo GLOW\niceglowlogo FROZEN\n\n${iceglowlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 12) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 12 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate ice glow logo
        const logoBuffer = await generateIceGlowLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `💠 *Ice Glow Logo Generated!*\nText: ${text}\n\n_Created by ${iceglowlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [ICEGLOWLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .icelogo (il) ----
  {
    name: 'icelogo',
    aliases: ['il', 'icetext', 'logoice'],
    description: 'Make an ice text logo',
    usage: '.icelogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `❄️ *ICE LOGO*\n\n*icelogo*\nicelogo <text>\n\n*Example:*\nicelogo WOLF\nicelogo FROST\nicelogo ICE\n\n${icelogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 12) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 12 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate ice logo
        const logoBuffer = await generateIceLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `❄️ *Ice Logo Generated!*\nText: ${text}\n\n_Created by ${icelogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [ICELOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .lightninglogo (ll) ----
  {
    name: 'lightninglogo',
    aliases: ['ll', 'lightningtext', 'logolightning'],
    description: 'Make a lightning text logo',
    usage: '.lightninglogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `⚡ *LIGHTNING LOGO*\n\n*lightninglogo*\nlightninglogo <text>\n\n*Example:*\nlightninglogo BOLT\nlightninglogo THOR\nlightninglogo STORM\n\n${lightninglogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate lightning logo
        const logoBuffer = await generateLightningLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `⚡ *Lightning Logo Generated!*\nText: ${text}\n\n_Created by ${lightninglogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [LIGHTNINGLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .logomenu (lm) ----
  {
    name: 'logomenu',
    aliases: ['lm', 'logos', 'logohelp', 'logocmds', 'designmenu', 'logolist'],
    description: 'Show available logo design commands',
    usage: '.logomenu',
    async execute(sock, msg) {
      const jid = msg.key.remoteJid;
      const prefix = database.getBotSetting('prefix') || '.';
      const botName = database.getBotSetting('botName') || 'JuneX-Ultra';
      const commandsText = `🌟 Premium metals

• ${prefix}goldlogo
• ${prefix}silverlogo
• ${prefix}platinumlogo
• ${prefix}chromelogo
• ${prefix}diamondlogo
• ${prefix}bronzelogo
• ${prefix}steellogo
• ${prefix}copperlogo
• ${prefix}titaniumlogo

🔥 Elemental effects

• ${prefix}firelogo
• ${prefix}icelogo
• ${prefix}iceglowlogo
• ${prefix}lightninglogo
• ${prefix}rainbowlogo
• ${prefix}sunlogo
• ${prefix}moonlogo

🎭 Mythical and magical

• ${prefix}dragonlogo
• ${prefix}phoenixlogo
• ${prefix}wizardlogo
• ${prefix}crystallogo
• ${prefix}darkmagiclogo

🌌 Dark and gothic

• ${prefix}shadowlogo
• ${prefix}smokelogo
• ${prefix}bloodlogo

💫 Glow and neon

• ${prefix}neonlogo
• ${prefix}glowlogo
• ${prefix}gradientlogo
• ${prefix}matrixlogo
• ${prefix}aqualogo

Powered by ${botName}
Use ${prefix}<command> followed by your text.`;
      await sock.sendMessage(
        jid,
        {
          text: `🎨 *LOGO DESIGN MENU*\n\n${commandsText}`,
        },
        {
          quoted: msg,
        },
      );
    },
  },

  // ---- .matrixlogo (ml) ----
  {
    name: 'matrixlogo',
    aliases: ['ml', 'matrixstyle', 'matrixname'],
    description: 'Make a matrix text logo',
    usage: '.matrixlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🟢 *MATRIX LOGO*\n\n*matrixlogo*\nmatrixlogo <text>\n\n*Example:*\nmatrixlogo WOLF\nmatrixlogo MATRIX\nmatrixlogo NEO\n\n${matrixlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 12) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 12 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate matrix logo
        const logoBuffer = await generateMatrixLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🟢 *Matrix Logo Generated!*\nText: ${text}\n\n_Created by ${matrixlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [MATRIXLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .moonlogo (mol) ----
  {
    name: 'moonlogo',
    aliases: ['mol', 'moontext', 'logomoon'],
    description: 'Make a moon text logo',
    usage: '.moonlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🌙 *MOON LOGO*\n\n*moonlogo*\nmoonlogo <text>\n\n*Example:*\nmoonlogo LUNA\nmoonlogo MOON\nmoonlogo NIGHT\n\n${moonlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate moon logo
        const logoBuffer = await generateMoonLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🌙 *Moon Logo Generated!*\nText: ${text}\n\n_Created by ${moonlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [MOONLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .neonlogo (nel) ----
  {
    name: 'neonlogo',
    aliases: ['nel', 'neontext', 'logoneon'],
    description: 'Make a neon text logo',
    usage: '.neonlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `💡 *NEON LOGO*\n\n*neonlogo*\nneonlogo <text>\n\n*Example:*\nneonlogo WOLF\nneonlogo NEON\nneonlogo GLOW\n\n${neonlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 15) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 15 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate neon logo locally
        const logoBuffer = await generateNeonLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `💡 *Neon Logo Generated!*\nText: ${text}\n\n_Created by ${neonlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [NEONLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .phoenixlogo (phl) ----
  {
    name: 'phoenixlogo',
    aliases: ['phl', 'phoenixtext', 'logophoenix'],
    description: 'Make a phoenix text logo',
    usage: '.phoenixlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🔥 *PHOENIX LOGO*\n\n*phoenixlogo*\nphoenixlogo <text>\n\n*Example:*\nphoenixlogo PHOENIX\nphoenixlogo REBIRTH\nphoenixlogo FIREBIRD\n\n${phoenixlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate phoenix logo
        const logoBuffer = await generatePhoenixLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🔥 *Phoenix Logo Generated!*\nText: ${text}\n\n_Created by ${phoenixlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [PHOENIXLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .platinumlogo (pll) ----
  {
    name: 'platinumlogo',
    aliases: ['pll', 'platinumtext', 'logoplatinum'],
    description: 'Make a platinum text logo',
    usage: '.platinumlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🔷 *PLATINUM LOGO*\n\n*platinumlogo*\nplatinumlogo <text>\n\n*Example:*\nplatinumlogo WOLF\nplatinumlogo PLATINUM\nplatinumlogo ELITE\n\n${platinumlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 15) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 15 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate platinum logo
        const logoBuffer = await generatePlatinumLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🔷 *Platinum Logo Generated!*\nText: ${text}\n\n_Created by ${platinumlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [PLATINUMLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .rainbowlogo (ral) ----
  {
    name: 'rainbowlogo',
    aliases: ['ral', 'rainbowtext', 'logorainbow'],
    description: 'Make a rainbow text logo',
    usage: '.rainbowlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🌈 *RAINBOW LOGO*\n\n*rainbowlogo*\nrainbowlogo <text>\n\n*Example:*\nrainbowlogo COLOR\nrainbowlogo RAINBOW\nrainbowlogo SPECTRUM\n\n${rainbowlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate rainbow logo
        const logoBuffer = await generateRainbowLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🌈 *Rainbow Logo Generated!*\nText: ${text}\n\n_Created by ${rainbowlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [RAINBOWLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .shadowlogo (sl) ----
  {
    name: 'shadowlogo',
    aliases: ['sl', 'shadowtext', 'logoshadow'],
    description: 'Make a shadow text logo',
    usage: '.shadowlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `👻 *SHADOW LOGO*\n\n*shadowlogo*\nshadowlogo <text>\n\n*Example:*\nshadowlogo WOLF\nshadowlogo SHADOW\nshadowlogo DARK\n\n${shadowlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ').toUpperCase();
        if (text.length > 12) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 12 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        const logoBuffer = await generateShadowLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `👻 *Shadow Logo Generated!*\nText: ${text}\n\n_Created by ${shadowlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [SHADOWLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .silverlogo (sil) ----
  {
    name: 'silverlogo',
    aliases: ['sil', 'silvertext', 'logosilver'],
    description: 'Make a silver text logo',
    usage: '.silverlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `⚪ *SILVER LOGO*\n\n*silverlogo*\nsilverlogo <text>\n\n*Example:*\nsilverlogo WOLF\nsilverlogo SILVER\nsilverlogo PREMIUM\n\n${silverlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 15) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 15 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate silver logo
        const logoBuffer = await generateSilverLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `⚪ *Silver Logo Generated!*\nText: ${text}\n\n_Created by ${silverlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [SILVERLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .smokelogo (sml) ----
  {
    name: 'smokelogo',
    aliases: ['sml', 'smoketext', 'logosmoke'],
    description: 'Make a smoke text logo',
    usage: '.smokelogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `💨 *SMOKE LOGO*\n\n*smokelogo*\nsmokelogo <text>\n\n*Example:*\nsmokelogo SMOKE\nsmokelogo VAPOR\nsmokelogo MIST\n\n${smokelogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate smoke logo
        const logoBuffer = await generateSmokeLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `💨 *Smoke Logo Generated!*\nText: ${text}\n\n_Created by ${smokelogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [SMOKELOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .steellogo (stl) ----
  {
    name: 'steellogo',
    aliases: ['stl', 'steeltext', 'logosteel'],
    description: 'Make a steel text logo',
    usage: '.steellogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🔩 *STEEL LOGO*\n\n*steelogo*\nsteelogo <text>\n\n*Example:*\nsteelogo WOLF\nsteelogo STEEL\nsteelogo INDUSTRIAL\n\n${steellogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 15) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 15 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate steel logo
        const logoBuffer = await generateSteelLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🔩 *Steel Logo Generated!*\nText: ${text}\n\n_Created by ${steellogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [STEELOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .sunlogo (sul) ----
  {
    name: 'sunlogo',
    aliases: ['sul', 'suntext', 'logosun'],
    description: 'Make a sun text logo',
    usage: '.sunlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `☀️ *SUN LOGO*\n\n*sunlogo*\nsunlogo <text>\n\n*Example:*\nsunlogo SUN\nsunlogo LIGHT\nsunlogo SOLAR\n\n${sunlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate sun logo
        const logoBuffer = await generateSunLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `☀️ *Sun Logo Generated!*\nText: ${text}\n\n_Created by ${sunlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [SUNLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .titaniumlogo (tl) ----
  {
    name: 'titaniumlogo',
    aliases: ['tl', 'titaniumtext', 'logotitanium'],
    description: 'Make a titanium text logo',
    usage: '.titaniumlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🔘 *TITANIUM LOGO*\n\n*titaniumlogo*\ntitaniumlogo <text>\n\n*Example:*\ntitaniumlogo WOLF\ntitaniumlogo TITANIUM\ntitaniumlogo ELITE\n\n${titaniumlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 15) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 15 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate titanium logo
        const logoBuffer = await generateTitaniumLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🔘 *Titanium Logo Generated!*\nText: ${text}\n\n_Created by ${titaniumlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [TITANIUMLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .wizardlogo (wl) ----
  {
    name: 'wizardlogo',
    aliases: ['wl', 'wizardtext', 'logowizard'],
    description: 'Make a wizard text logo',
    usage: '.wizardlogo <text>',
    async execute(sock, m, args) {
      const jid = m.key.remoteJid;
      try {
        if (args.length === 0) {
          await sock.sendMessage(
            jid,
            {
              text: `🧙‍♂️ *WIZARD LOGO*\n\n*wizardlogo*\nwizardlogo <text>\n\n*Example:*\nwizardlogo WIZARD\nwizardlogo MAGIC\nwizardlogo SPELL\n\n${wizardlogoGetFooter(m.key.participant || m.key.remoteJid)}`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        const text = args.join(' ');
        if (text.length > 10) {
          await sock.sendMessage(
            jid,
            {
              text: `❌ *ERROR*\n\nText too long!\nMaximum 10 characters\nYour text: "${text}" (${text.length} chars)`,
            },
            {
              quoted: m,
            },
          );
          return;
        }
        // React to indicate processing
        await sock.sendMessage(jid, {
          react: {
            text: '⏳',
            key: m.key,
          },
        });
        // Generate wizard logo
        const logoBuffer = await generateWizardLogo(text);
        await sock.sendMessage(
          jid,
          {
            image: logoBuffer,
            caption: `🧙‍♂️ *Wizard Logo Generated!*\nText: ${text}\n\n_Created by ${wizardlogoGetBotName()}_`,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [WIZARDLOGO] ERROR:', error);
        await sock
          .sendMessage(jid, {
            react: {
              text: '❌',
              key: m.key,
            },
          })
          .catch(() => {});
        await sock.sendMessage(
          jid,
          {
            text: `❌ *ERROR*\n\n${error.message}\nPlease try again with shorter text`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },
];
