(() => {
  const journey = document.querySelector("[data-stellar-journey]");
  const canvas = journey?.querySelector("[data-stellar-canvas]");
  const context = canvas?.getContext("2d");
  if (!context) return;

  const glowCanvas = journey.querySelector("[data-stellar-glow]");
  const glowContext = glowCanvas?.getContext("2d");
  const footer = journey.querySelector(".lab-footer");
  const scene = canvas.parentElement;
  const chapters = [...journey.querySelectorAll("[data-chapter]")];
  const chapterLinks = [...document.querySelectorAll(".chapter-links a")];
  const scrollHint = journey.querySelector("[data-scroll-hint]");
  const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
  const turn = 2 * Math.PI;

  const constellation = [
    [-.91, .24, .10], [-.62, -.33, .12], [-.24, -.74, .23],
    [-.12, -.01, -.1], [.39, -.43, .02], [.87, -.16, -.18],
    [.63, .45, .32], [.14, .69, -.1], [-.49, .44, -.25],
  ];
  const links = [
    [0, 1], [0, 8], [1, 2], [1, 3], [2, 4], [3, 4], [3, 6],
    [3, 7], [3, 8], [4, 5], [4, 6], [5, 6], [6, 7], [7, 8],
  ];
  const orbits = [
    { radius: 1.01, pitch: .42, heading: -.42, phase: .18 },
    { radius: .87, pitch: .87, heading: .85, phase: .95 },
    { radius: .76, pitch: 1.1, heading: -1.04, phase: -.28 },
  ];
  // The glow and drift change with the shape as the background moves between chapters.
  const poses = [
    { x: .52, y: .57, width: .45, height: .66, pitch: 1, roll: -.19,
      push: .02, curl: .22, tilt: .12, reach: .7, tint: "#a5ace2", colorMix: .04, light: 1.29 },
    { x: .65, y: .50, width: .35, height: .445, pitch: .18, roll: .14,
      push: .18, curl: 0, tilt: .11, reach: .59, tint: "#b7becd", colorMix: .06, light: 1.16 },
    { x: .63, y: .50, width: .38, height: .46, pitch: .46, roll: -.30,
      push: -.055, curl: -.22, tilt: .21, reach: .65, tint: "#a3afd7", colorMix: .08, light: 1.33 },
    { x: .57, y: .48, width: .37, height: .47, pitch: .29, roll: .19,
      push: -.15, curl: .035, tilt: .10, reach: .65, tint: "#a2b8a8", colorMix: .33, light: 1.12 },
    { x: .65, y: .49, width: .40, height: .49, pitch: .40, roll: -.27,
      push: .10, curl: .14, tilt: .12, reach: .83, tint: "#a597c6", colorMix: .34, light: 1.04 },
    { x: .65, y: .50, width: .36, height: .44, pitch: .20, roll: -.10,
      push: -.075, curl: .035, tilt: .11, reach: .44, tint: "#cad0ed", colorMix: .05, light: 1.13 },
  ];

  // A seeded generator keeps the same sky when reloading or resizing.
  let seed = 57031;

  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function scatter() {
    return random() + random() + random() - 1.5;
  }

  function mix(a, b, amount) {
    return a + (b - a) * amount;
  }

  function smooth(value) {
    return value * value * (3 - 2 * value);
  }

  function unit(value) {
    return Math.max(0, Math.min(1, value));
  }

  function colorChannels(color) {
    return [1, 3, 5].map(offset => Number.parseInt(color.slice(offset, offset + 2), 16));
  }

  function pointerFalloff(dx, dy, inverseSquare) {
    const near = unit(1 - (dx * dx + dy * dy) * inverseSquare);
    return .13 + .87 * near * near;
  }

  function dustState() {
    return { dx: 0, dy: 0, energy: 0 };
  }

  function alongLink([a, b], sparkleChance, spread) {
    const clustered = random() < sparkleChance;
    const sample = random();
    const amount = clustered ? Math.round(sample) : sample;
    return a.map((coordinate, axis) => mix(coordinate, b[axis], amount) + scatter() * spread);
  }

  function meshEdges() {
    const count = 22;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const nodes = Array.from({ length: count }, (_, index) => {
      const y = 1 - 2 * (index + .5) / count;
      const radius = Math.sqrt(1 - y * y);
      const angle = index * goldenAngle;
      return [radius * Math.cos(angle), y, radius * Math.sin(angle)];
    });
    const result = new Map();
    nodes.forEach((node, index) => {
      const nearest = nodes
        .map(([x, y, z], neighbor) => ({ neighbor, distance: Math.hypot(x - node[0], y - node[1], z - node[2]) }))
        .filter(item => item.neighbor !== index)
        .sort((first, second) => first.distance - second.distance)
        .slice(0, 4);
      for (const { neighbor } of nearest) {
        const key = Math.min(index, neighbor) * count + Math.max(index, neighbor);
        result.set(key, [node, nodes[neighbor]]);
      }
    });
    return [...result.values()];
  }

  const mesh = meshEdges();
  const constellationEdges = links.map(([a, b]) => [constellation[a], constellation[b]]);

  function spiralPoint(index) {
    const radius = .085 + 1.015 * Math.pow(random(), .67);
    const dust = index % 13 < 3;
    const spread = dust ? .65 : .126;
    const angle = index % 3 * turn / 3 + 6.2 * radius + scatter() * spread;
    const drift = scatter() * (.02 + radius * (dust ? .16 : .055));
    return [
      (radius + drift) * Math.cos(angle),
      (radius + drift) * Math.sin(angle),
      scatter() * (.12 - radius * .06),
    ];
  }

  function spherePoint(index) {
    const point = alongLink(mesh[index % mesh.length], .26, .030);
    const radius = Math.hypot(...point);
    const shell = .96 + scatter() * .07;
    return point.map(coordinate => coordinate * shell / radius);
  }

  function orbitPoint(index) {
    const track = orbits[index % orbits.length];
    const radius = track.radius + scatter() * .14;
    const knot = Math.floor(index / orbits.length) % 3;
    const angle = random() < .58 ? knot * turn / 3 + track.phase + scatter() * .85 : random() * turn;
    const x = radius * Math.cos(angle);
    const y = radius * Math.sin(angle) * Math.cos(track.pitch);
    return [
      x * Math.cos(track.heading) - y * Math.sin(track.heading),
      x * Math.sin(track.heading) + y * Math.cos(track.heading),
      radius * Math.sin(angle) * Math.sin(track.pitch) + scatter() * .05,
    ];
  }

  function haloPoint(index) {
    const angle = random() * turn;
    const band = index % 4;
    const radius = .60 + band * .054 + scatter() * (.03 + band * .038);
    return [radius * Math.cos(angle), radius * Math.sin(angle) * .87, scatter() * .1];
  }

  function cloudPoint(index) {
    const angle = random() * turn;
    const fold = .75 + .17 * Math.sin(3 * angle + .6) + .075 * Math.sin(5 * angle);
    const radius = index % 5 === 0 ? Math.sqrt(random()) * .43 : fold + scatter() * .41;
    return [
      Math.cos(angle) * radius * .95,
      Math.sin(angle) * radius,
      Math.cos(2 * angle) * .16 + scatter() * .23,
    ];
  }

  function constellationPoint(index) {
    return alongLink(constellationEdges[index % constellationEdges.length], .31, .032);
  }

  function makeGlow(color) {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 64;
    const ink = sprite.getContext("2d");
    const fade = ink.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, color);
    fade.addColorStop(.16, color + "96");
    fade.addColorStop(.48, color + "20");
    fade.addColorStop(1, color + "00");
    ink.fillStyle = fade;
    ink.fillRect(0, 0, 64, 64);
    return sprite;
  }

  const colors = ["#bbc4e3", "#969cbf", "#d3d4e0", "#f3f3ff", "#e1ebe5"];
  const groups = colors.map(color => ({ channels: colorChannels(color), glow: makeGlow(color), stars: [] }));
  const fog = poses.map(pose => makeGlow(pose.tint));
  const tints = poses.map(pose => colorChannels(pose.tint));
  const shapes = [spiralPoint, spherePoint, orbitPoint, haloPoint, cloudPoint, constellationPoint];

  for (let index = 0; index < 9700; index++) {
    const spectrum = random();
    const band = spectrum < .17 ? 0 : spectrum < .33 ? 1 : spectrum < .56 ? 2 : spectrum < .93 ? 3 : 4;
    const size = .45 + Math.pow(random(), 5.2) * 1.54;
    groups[band].stars.push({
      shapes: shapes.map(shape => shape(index)),
      opacity: .25 + random() * .70,
      size,
      halo: size > 1.53,
      delay: (random() - .5) * .29,
      lift: scatter() * .12,
      dust: index % 5 === 0 ? dustState() : null,
    });
  }

  const background = Array.from({ length: 1450 }, () => ({
    x: random(),
    y: random(),
    radius: .24 + random() * .76,
    opacity: .08 + random() * .28,
    dust: dustState(),
  }));

  let width = 0;
  let height = 0;
  let scrollInset = 0;
  let frame = 0;
  let lastFrame = 0;
  let progress = 0;
  let targetProgress = 0;
  let footerProgress = 0;
  let targetFooter = 0;
  let activeChapter = -1;
  let pointerX = .5;
  let pointerY = .5;
  let pointerPower = 0;
  let pointerWake = 0;
  let targetX = .5;
  let targetY = .5;
  let targetPower = 0;
  let visible = true;
  let dustMoving = false;
  let reduceMotion = motionPreference.matches;

  function moveDust(dust, x, y, field) {
    const dx = field.x - x;
    const dy = field.y - y;
    const near = unit(1 - (dx * dx + dy * dy) * field.inverseSquare);
    const pull = near * (2 - near) * field.power;
    const turn = pull * field.curl * (.36 + .64 * (1 - near));
    const targetX = (dx * pull * .96 - dy * turn) / width;
    const targetY = (dy * pull * .96 + dx * turn) / height;
    const easing = pull > dust.energy ? field.capture : field.release;

    dust.dx = approach(dust.dx, targetX, easing, .00016);
    dust.dy = approach(dust.dy, targetY, easing, .00016);
    dust.energy = approach(dust.energy, pull, easing, .004);
    dustMoving ||= dust.dx !== targetX || dust.dy !== targetY || dust.energy !== pull;
  }

  function draw(elapsed = 0) {
    if (!width || !height) return;
    const compact = width <= 760;
    const from = Math.min(Math.floor(progress), poses.length - 2);
    const to = from + 1;
    const amount = smooth(progress - from);
    const start = poses[from];
    const end = poses[to];
    const sweep = Math.sin(amount * Math.PI);
    const delayStrength = 4 * amount * (1 - amount);
    const centerX = width * (compact ? .52 : mix(start.x, end.x, amount));
    const footerShift = footerProgress * (compact ? .16 : .08);
    const centerY = height * ((compact ? .32 : mix(start.y, end.y, amount)) + footerShift);
    const tallRadius = height * mix(start.height, end.height, amount);
    const extent = compact
      ? Math.min(width * .57, tallRadius * .72)
      : Math.min(width * mix(start.width, end.width, amount), tallRadius);
    const radius = extent * (1 + footerProgress * .24);
    const light = mix(start.light, end.light, amount);
    const cursorX = pointerX * width;
    const cursorY = pointerY * height;
    const pointerStrength = unit(pointerPower + pointerWake * .83);
    const tiltX = (pointerX * 2 - 1) * pointerStrength;
    const tiltY = (pointerY * 2 - 1) * pointerStrength;
    const tilt = mix(start.tilt, end.tilt, amount);
    const roll = mix(start.roll, end.roll, amount) + sweep * .26 + tiltX * tilt * .65;
    const pitch = mix(start.pitch, end.pitch, amount) + tiltY * tilt;
    const cosRoll = Math.cos(roll);
    const sinRoll = Math.sin(roll);
    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    const yaw = sweep * .17 + tiltX * tilt;
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const push = pointerStrength * mix(start.push, end.push, amount);
    const curl = pointerStrength * mix(start.curl, end.curl, amount);
    const reach = Math.min(width, height) * mix(start.reach, end.reach, amount);
    const inverseSquare = 1 / (reach * reach);
    const field = elapsed && {
      x: cursorX,
      y: cursorY,
      inverseSquare: inverseSquare / (.58 * .58),
      power: unit(pointerPower * .36 + Math.sqrt(pointerWake) * 1.16),
      curl: mix(.24 + start.curl, .24 + end.curl, amount),
      capture: 1 - Math.exp(-14 * elapsed),
      release: 1 - Math.exp(-4.2 * elapsed),
    };
    if (field) dustMoving = false;

    context.globalCompositeOperation = "source-over";
    context.clearRect(0, 0, width, height);
    if (glowContext) {
      glowContext.clearRect(0, 0, width, height);
      glowContext.globalCompositeOperation = "lighter";
    }
    context.fillStyle = "#ced2e8";
    const dustCount = compact ? 860 : background.length;
    if (glowContext) glowContext.fillStyle = "#ced2e8";
    for (let index = 0; index < dustCount; index++) {
      const star = background[index];
      const x = width * star.x;
      const y = height * star.y;
      if (field) moveDust(star.dust, x, y, field);
      const shiftedX = x + star.dust.dx * width;
      const shiftedY = y + star.dust.dy * height;
      const size = star.radius * (1 + star.dust.energy * 2.25);
      context.globalAlpha = unit(star.opacity * (.78 + star.dust.energy * 2.65));
      context.fillRect(shiftedX - size * .5, shiftedY - size * .5, size, size);
      if (glowContext && star.dust.energy > .095) {
        glowContext.globalAlpha = star.dust.energy * .22;
        glowContext.fillRect(shiftedX - size * 2.5, shiftedY - size * 2.5, size * 5, size * 5);
      }
    }

    context.globalCompositeOperation = "lighter";
    const fogSize = radius * 2.9;
    context.globalAlpha = (1 - amount) * .11;
    context.drawImage(fog[from], centerX - fogSize / 2, centerY - fogSize / 2, fogSize, fogSize);
    context.globalAlpha = amount * .11;
    context.drawImage(fog[to], centerX - fogSize / 2, centerY - fogSize / 2, fogSize, fogSize);
    if (pointerStrength > 0) {
      const spotSize = reach * 1.15;
      context.globalAlpha = .15 * pointerStrength;
      context.drawImage(fog[amount < .5 ? from : to], cursorX - spotSize / 2, cursorY - spotSize / 2, spotSize, spotSize);
    }

    const tint = tints[from].map((channel, index) => mix(channel, tints[to][index], amount));
    const colorMix = mix(start.colorMix, end.colorMix, amount);
    for (const group of groups) {
      const channels = group.channels.map((channel, index) => Math.round(mix(channel, tint[index], colorMix)));
      context.fillStyle = "rgb(" + channels.join(",") + ")";
      if (glowContext) glowContext.fillStyle = context.fillStyle;
      const starCount = Math.round(group.stars.length * (compact ? .56 : 1));
      for (let index = 0; index < starCount; index++) {
        const star = group.stars[index];
        const [ax, ay, az] = star.shapes[from];
        const [bx, by, bz] = star.shapes[to];
        const blend = amount + delayStrength * star.delay;
        const x = mix(ax, bx, blend);
        const y = mix(ay, by, blend);
        const z = mix(az, bz, blend) + sweep * star.lift;

        const rollX = x * cosRoll - y * sinRoll;
        const rollY = x * sinRoll + y * cosRoll;
        const tiltedZ = rollY * sinPitch + z * cosPitch;
        const depth = tiltedZ * cosYaw - rollX * sinYaw;
        const perspective = 1 / (1 - depth * .29);
        const projectedX = centerX + (rollX * cosYaw + tiltedZ * sinYaw) * radius * perspective;
        const projectedY = centerY + (rollY * cosPitch - z * sinPitch) * radius * perspective;
        const dx = projectedX - cursorX;
        const dy = projectedY - cursorY;
        const weight = pointerFalloff(dx, dy, inverseSquare);
        const drift = star.dust;
        if (field && drift) moveDust(drift, projectedX, projectedY, field);
        const screenX = projectedX + (dx * push - dy * curl) * weight + (drift?.dx ?? 0) * width;
        const screenY = projectedY + (dy * push + dx * curl) * weight + (drift?.dy ?? 0) * height;
        const size = star.size * perspective * (compact ? .9 : 1) * light;
        const brightness = unit(star.opacity * perspective * light * (1 + pointerStrength * weight * .28 + (drift?.energy ?? 0)));

        if (glowContext && star.size > .77) {
          const glowSize = size * (4.3 + sweep * 1.45);
          glowContext.globalAlpha = brightness * .26;
          glowContext.fillRect(screenX - glowSize * .5, screenY - glowSize * .5, glowSize, glowSize);
        }

        if (star.halo) {
          const halo = size * 4.35;
          context.globalAlpha = brightness * .58;
          context.drawImage(group.glow, screenX - halo, screenY - halo, halo * 2, halo * 2);
        }
        context.globalAlpha = brightness;
        context.fillRect(screenX - size * .5, screenY - size * .5, size, size);
      }
    }

    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    if (pointerPower > 0 && !compact) {
      context.globalAlpha = pointerPower * .62;
      context.strokeStyle = "#cbd5fa";
      context.lineWidth = 1;
      context.beginPath();
      context.arc(cursorX, cursorY, 10 + pointerWake * 6, 0, turn);
      context.stroke();
      context.globalAlpha = Math.min(1, pointerPower + pointerWake);
      context.fillStyle = "#f1f2fc";
      context.fillRect(cursorX - 1, cursorY - 1, 2, 2);
      context.globalAlpha = 1;
    }
  }

  function readTimeline() {
    const scroll = -journey.getBoundingClientRect().top + scrollInset;
    const upcoming = chapters.findIndex(chapter => chapter.offsetTop > scroll);
    if (upcoming < 0) {
      targetProgress = chapters.length - 1;
    } else if (upcoming === 0) {
      targetProgress = 0;
    } else {
      const start = chapters[upcoming - 1].offsetTop;
      const end = chapters[upcoming].offsetTop;
      const position = (scroll - start) / Math.max(1, end - start);
      targetProgress = upcoming - 1 + unit((position - .17) / .70);
    }

    targetFooter = footer ? unit((height - footer.getBoundingClientRect().top) / Math.max(1, footer.clientHeight)) : 0;
    const chapter = Math.round(targetProgress);
    const chapterChanged = chapter !== activeChapter;
    if (chapterChanged) {
      chapterLinks[activeChapter]?.removeAttribute("aria-current");
      chapterLinks[chapter]?.setAttribute("aria-current", "location");
      activeChapter = chapter;
    }
    if (reduceMotion && (chapterChanged || footerProgress !== targetFooter)) {
      progress = chapter;
      footerProgress = targetFooter;
      draw();
    }
    updateMotion();
  }

  function fit() {
    width = scene.clientWidth;
    height = scene.clientHeight;
    const density = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    context.setTransform(density, 0, 0, density, 0, 0);
    if (glowContext) {
      const glowDensity = .52;
      glowCanvas.width = Math.round(width * glowDensity);
      glowCanvas.height = Math.round(height * glowDensity);
      glowContext.setTransform(glowDensity, 0, 0, glowDensity, 0, 0);
    }
    scrollInset = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    readTimeline();
    draw();
  }

  function motionAllowed() {
    return width > 0 && height > 0 && visible && !reduceMotion && !document.hidden;
  }

  function hasMotion() {
    return progress !== targetProgress || footerProgress !== targetFooter || pointerX !== targetX ||
      pointerY !== targetY || pointerPower !== targetPower || pointerWake > 0 || dustMoving;
  }

  function approach(current, target, easing, threshold = .001) {
    return Math.abs(target - current) < threshold ? target : mix(current, target, easing);
  }

  function animate(now) {
    frame = 0;
    if (motionAllowed()) {
      const step = lastFrame ? Math.min(now - lastFrame, 50) / 1000 : 1 / 60;
      const easing = 1 - Math.exp(-10 * step);
      lastFrame = now;
      progress = approach(progress, targetProgress, easing);
      footerProgress = approach(footerProgress, targetFooter, easing);
      pointerX = approach(pointerX, targetX, easing);
      pointerY = approach(pointerY, targetY, easing);
      pointerPower = approach(pointerPower, targetPower, easing);
      pointerWake = approach(pointerWake, 0, 1 - Math.exp(-3.25 * step));
      draw(step);
    }
    updateMotion();
  }

  function updateMotion() {
    if (motionAllowed() && hasMotion()) {
      if (!frame) frame = requestAnimationFrame(animate);
    } else {
      cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = 0;
    }
  }

  function applyMotionPreference() {
    reduceMotion = motionPreference.matches;
    scrollHint.hidden = reduceMotion;
    if (reduceMotion) {
      progress = Math.max(0, activeChapter);
      footerProgress = targetFooter;
      pointerPower = targetPower = pointerWake = 0;
      const restingDust = dustState();
      for (const star of background) Object.assign(star.dust, restingDust);
      for (const group of groups) {
        for (const star of group.stars) {
          if (star.dust) Object.assign(star.dust, restingDust);
        }
      }
      dustMoving = false;
      draw();
    }
    readTimeline();
    updateMotion();
  }

  window.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" || !motionAllowed()) return;
    const x = unit(event.clientX / width);
    const y = unit(event.clientY / height);
    const movement = Math.hypot(x - targetX, y - targetY);
    targetX = x;
    targetY = y;
    if (!targetPower && pointerPower < .01) {
      pointerX = targetX;
      pointerY = targetY;
    }
    targetPower = .38;
    pointerWake = Math.max(pointerWake, Math.min(.85, .24 + movement * 6.5));
    updateMotion();
  }, { passive: true });

  function releasePointer() {
    targetPower = 0;
    pointerWake = 0;
    updateMotion();
  }

  document.documentElement.addEventListener("pointerleave", releasePointer);
  window.addEventListener("blur", releasePointer);

  canvas.hidden = false;
  if (glowContext) glowCanvas.hidden = false;
  journey.dataset.stellarReady = "";
  fit();
  if (!reduceMotion) progress = targetProgress;
  footerProgress = targetFooter;
  draw();
  applyMotionPreference();

  window.addEventListener("scroll", readTimeline, { passive: true });
  document.addEventListener("visibilitychange", updateMotion);
  motionPreference.addEventListener("change", applyMotionPreference);
  new ResizeObserver(fit).observe(scene);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateMotion();
  }).observe(scene);
})();
