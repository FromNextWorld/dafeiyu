// Resident paths use Blender XY in metres. In the Three scene this is (world.x, -world.z).
(function () {
  'use strict';
  window.__t667u_mods['js/resident_paths.js'] = function () {
    const RUG = [2.00, 1.96];
    const MEAL = [1.974, 1.785];
    const NEST_STEP = [3.25, 4.46];
    const NEST_SEAT = [3.30, 3.03];
    // The north opening has a low saddle. The west/east aisles connect it to the rug.
    const AISLES = [[1.42, 1.55], [1.42, 3.60], [1.98, 4.45], [2.85, 4.48],
      [3.85, 4.48], [4.88, 3.97], [5.05, 3.25], [4.90, 1.96],
      [4.10, 0.67], [2.05, 0.67], [1.60, 0.86]];
    const furniture = new Set(['B01', 'B02', 'B04', 'B06']);

    function obstacle(c) {
      // Offset every supporting edge of the convex hull, including the fur allowance.
      const radius = furniture.has(c.code) ? 0.46 : 0.17;
      const xy = c.hull;
      const area = xy.reduce((a, [x, y], i) => {
        const next = xy[(i + 1) % xy.length];
        return a + x * next[1] - y * next[0];
      }, 0);
      const planes = [];
      for (let i = 0; i < xy.length; i++) {
        const [x, y] = xy[i], [qx, qy] = xy[(i + 1) % xy.length];
        const len = Math.hypot(qx - x, qy - y);
        if (!len) continue;
        const nx = (qy - y) / len * Math.sign(area), ny = (x - qx) / len * Math.sign(area);
        planes.push([nx, ny, nx * x + ny * y + radius]);
      }
      return planes;
    }

    // Clip the whole segment against every half-plane of the padded footprint.
    function crosses(a, b, planes) {
      let enter = 0, exit = 1;
      for (const [x, y, limit] of planes) {
        const dist = x * a[0] + y * a[1] - limit;
        const delta = x * (b[0] - a[0]) + y * (b[1] - a[1]);
        if (Math.abs(delta) < 1e-9) {
          if (dist > 0) return false;
        } else if (delta < 0) enter = Math.max(enter, -dist / delta);
        else exit = Math.min(exit, -dist / delta);
        if (enter > exit) return false;
      }
      return true;
    }

    function clearsPlayer(a, b, player) {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((player.x - a[0]) * dx + (player.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const gap = Math.hypot(a[0] + t * dx - player.x, a[1] + t * dy - player.y);
      // If the visitor moved into our space, allow a direction that immediately separates us.
      return gap >= 0.42 || (t === 0 && Math.hypot(b[0] - player.x, b[1] - player.y) > gap);
    }

    function createResidentPaths(colliders) {
      const obstacles = colliders.filter(c => c.hull?.length >= 3).map(obstacle);
      function canWalk(a, b, player) {
        return b[0] >= 0.18 && b[0] <= 6.42 && b[1] >= 0.18 && b[1] <= 5.22
          && clearsPlayer(a, b, player) && obstacles.every(h => !crosses(a, b, h));
      }
      function route(start, goal, player) {
        if (canWalk(start, goal, player)) return [goal];
        const points = [start, goal, ...AISLES];
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4;
          points.push([player.x + 0.51 * Math.cos(a), player.y + 0.51 * Math.sin(a)]);
        }
        const dist = points.map(() => Infinity), previous = [], visited = new Set();
        dist[0] = 0;
        while (true) {
          let cur = -1, best = Infinity;
          for (let i = 0; i < points.length; i++) {
            if (!visited.has(i) && dist[i] < best) { cur = i; best = dist[i]; }
          }
          if (cur === -1) return [];
          if (cur === 1) break;
          visited.add(cur);
          for (let i = 1; i < points.length; i++) {
            if (visited.has(i)) continue;
            const d = best + Math.hypot(points[cur][0] - points[i][0], points[cur][1] - points[i][1]);
            if (d < dist[i] && canWalk(points[cur], points[i], player)) {
              dist[i] = d;
              previous[i] = cur;
            }
          }
        }
        const result = [];
        for (let i = 1; i !== 0; i = previous[i]) result.unshift(points[i]);
        return result;
      }
      return { route, clearsPlayer };
    }

    return { RUG, MEAL, NEST_STEP, NEST_SEAT, createResidentPaths };
  };
})();
