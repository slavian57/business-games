import { approaches, decisionTime, departure, needsPermit, platformFor, trainOnLine } from "./shift.mjs?v=12";

const colors = { A: "#ff9a79", B: "#9ce4d0", C: "#cab5ed" };
const ink = "#271e39";
const mobileLayout = matchMedia("(max-width: 700px)");
export const backdrop = new Image();
backdrop.src = "assets/arcade-yard.webp";
export const tramSprites = new Image();
tramSprites.src = "assets/tram-sprites.webp";

export function draw(canvas, shift, reduced) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const pixelRatio = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(width * pixelRatio) || canvas.height !== Math.round(height * pixelRatio)) {
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.fillStyle = "#493859";
  ctx.fillRect(0, 0, width, height);
  if (backdrop.naturalWidth) {
    const scale = Math.max(width / backdrop.width, height / backdrop.height);
    const artWidth = backdrop.width * scale;
    const artHeight = backdrop.height * scale;
    ctx.drawImage(backdrop, (width - artWidth) / 2, (height - artHeight) * .53, artWidth, artHeight);
  }
  const dusk = ctx.createLinearGradient(0, 0, 0, height);
  dusk.addColorStop(0, "#2c1e3b24");
  dusk.addColorStop(.58, "#4223403c");
  dusk.addColorStop(1, "#28192d62");
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 0, width, height);
  const mobile = mobileLayout.matches;
  const gap = mobile ? 54 : 0;
  const count = shift.stage ? 3 : 2;
  const laneHeight = (height - gap * (count - 1)) / count;
  const platforms = Object.fromEntries((shift.stage ? ["main", "east"] : ["main"]).map((id, index) => {
    const middle = laneHeight * (index + 1) + gap * (index + .5);
    const busy = shift.now < shift.platforms[id] && ["play", "demo"].includes(shift.phase);
    return [id, {
      middle, busy, color: busy ? "#ff9a79" : id === "main" ? "#ffe6b9" : "#e5d4fc",
      junction: [width * (mobile ? .85 : .697), middle],
      stop: [width * (mobile ? .966 : .793), middle],
    }];
  }));
  const sidingX = width * (mobile ? .807 : .652);
  const lines = ["A", "B", "C"].slice(0, count).map((line, index) => {
    const y = laneHeight * (index + (mobile ? .485 : .56)) + gap * index;
    const x = width * (mobile ? .46 : .50);
    const split = laneHeight * (mobile ? .115 : .155);
    const switchPoint = [x, y];
    const path = route => {
      const direction = route === "local" ? -1 : 1;
      const branchY = y + direction * split;
      const platform = platforms[platformFor(shift, line, route)];
      const bend = [width * (direction < 0 ? .573 : .555), branchY];
      if (!platform) return [switchPoint, bend, [width * (mobile ? .70 : .615), branchY]];
      const before = platform.middle + Math.sign(y - platform.middle) * 26;
      return [switchPoint, bend, [sidingX, branchY], [sidingX, before], platform.junction, platform.stop];
    };
    return { line, x, y, local: path("local"), express: path("express") };
  });

  for (const { junction, stop, middle, busy, color } of Object.values(platforms)) {
    ctx.beginPath();
    ctx.roundRect(junction[0] - 6, middle - 17, stop[0] - junction[0] + 14, 34, 5);
    ctx.fillStyle = busy ? "#684154" : "#65515e";
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  for (const { line, x, y, local, express } of lines) {
    const laneColor = colors[line];
    rail(ctx, [[width * .038, y], [x, y]], laneColor);
    for (const [route, track] of [["local", local], ["express", express]]) {
      const platform = platforms[platformFor(shift, line, route)];
      rail(ctx, platform ? track.slice(0, -1) : track, platform?.color ?? "#f0d7fa");
    }
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = needsPermit(shift, trainOnLine(shift, line)) ? "#ff9a79" : laneColor;
    ctx.stroke();
    const head = trainOnLine(shift, line);
    const gauge = head && shift.now >= head.at ? head : null;
    if (gauge && shift.phase === "play") {
      ctx.beginPath();
      const progress = gauge.waiting ? 1 : Math.max(0, 1 - (shift.now - gauge.at) / decisionTime);
      ctx.strokeStyle = gauge.waiting ? "#ffe6b9" : ctx.strokeStyle;
      ctx.arc(x, y, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.stroke();
    }
  }
  for (const { junction, stop, color } of Object.values(platforms)) rail(ctx, [junction, stop], color);
  for (const { line, x, y, local, express } of lines) {
    const head = trainOnLine(shift, line);
    for (const train of shift.trains) {
      if (train.line !== line || shift.now < train.at - approaches ||
        (!train.route && train !== head) ||
        (train.route && shift.now > train.sentAt + departure)) continue;
      const progress = Math.min(1, (shift.now - train.at + approaches) / approaches);
      const age = train.route ? (shift.now - train.sentAt) / departure : 0;
      const motion = reduced ? Number(progress >= 1) : progress;
      const exitProgress = reduced ? 1 : Math.max(0, Math.min(1, age));
      const position = train.route
        ? pointOnTrack(train.route === "local" ? local : express, exitProgress)
        : [width * .09 + (x - width * .09) * motion, y];
      tram(ctx, ...position, line, mobile, train.route, age, train[train.route]);
    }
  }
  for (const [id, { stop, busy }] of Object.entries(platforms)) {
    const arrived = busy && shift.events.findLast(event => event.platform === id);
    if (arrived && shift.now > arrived.time + departure) {
      tram(ctx, ...stop, arrived.line, mobile, arrived.route, 1, arrived.boarded);
    }
  }
}

function pointOnTrack(points, progress) {
  const lengths = points.slice(1).map(([x, y], index) =>
    Math.hypot(x - points[index][0], y - points[index][1]));
  let distance = lengths.reduce((total, length) => total + length, 0) * progress;
  for (const [index, length] of lengths.entries()) {
    if (distance <= length && length > 0) {
      const [x, y] = points[index];
      const [endX, endY] = points[index + 1];
      return [x + (endX - x) * distance / length, y + (endY - y) * distance / length];
    }
    distance -= length;
  }
  return points.at(-1);
}

function rail(ctx, points, color) {
  const [first, ...rest] = points;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(...first);
  for (const next of rest) ctx.lineTo(...next);
  ctx.strokeStyle = "#2d2035ed";
  ctx.lineWidth = 19;
  ctx.stroke();
  ctx.setLineDash([2, 11]);
  ctx.strokeStyle = "#bba089";
  ctx.lineWidth = 13;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 9;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.strokeStyle = ink;
  ctx.stroke();
}

function tram(ctx, x, y, line, mobile, route, progress, boarded) {
  const scale = mobile ? .83 : 1;
  ctx.save();
  ctx.translate(x, y - 10);
  ctx.scale(scale, scale);
  if (route === "missed") ctx.globalAlpha = Math.max(0, 1 - progress);
  const light = ctx.createRadialGradient(2, 2, 0, 9, 2, 50);
  light.addColorStop(0, "#ffe1a0b8");
  light.addColorStop(1, "#ffe1a000");
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.lineTo(45, -9);
  ctx.lineTo(45, 13);
  ctx.closePath();
  ctx.fill();
  if (tramSprites.naturalWidth) {
    ctx.save();
    ctx.shadowColor = "#1f102ad9";
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 3;
    ctx.drawImage(tramSprites, 0, "ABC".indexOf(line) * 144, 256, 144, -80, -39, 90, 51);
    ctx.restore();
  } else {
    ctx.fillStyle = ink;
    ctx.fillRect(-53, 5, 13, 11);
    ctx.fillRect(-16, 5, 13, 11);
    ctx.beginPath();
    ctx.roundRect(-58, -22, 65, 34, [6, 12, 5, 5]);
    ctx.fillStyle = colors[line];
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.fillStyle = "#fff1c7";
    for (let i = 0; i < 4; i++) ctx.fillRect(-52 + 13 * i, -16, 9, 12);
  }
  if (route && route !== "missed") {
    ctx.globalAlpha = Math.min(1, (1 - progress) * 2);
    ctx.fillStyle = "#fff0cb";
    ctx.font = "850 21px Golos, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`+${boarded}`, -31, -39 - progress * 16);
  }
  ctx.restore();
}
