// Unified Third-Person & First-Person roam controller with 3D Jumping (onto furniture), dual seats & auto-walk to clicked props
// Blender coordinates internally: x east (0..6.6), y north (0..5.4), z up (0..2.8)
(function () {
  'use strict';
  window.__t667u_mods['js/walk.js'] = function () {
    const THREE = window.__t667u_req('vendor/three/three.module.js');

    const ROOM = { x0: 0.0, x1: 6.6, y0: 0.0, y1: 5.4, z0: 0.0, z1: 2.8 };
    const EYE_HEIGHTS = [
      { h: 0.50, label: '小肥鱼视线 0.50 m' },
      { h: 1.21, label: '站着 1.21 m' },
      { h: 0.99, label: '坐在窝里 0.99 m' },
      { h: 1.60, label: '大人 1.60 m' },
    ];

    const SEATS = {
      nest: {
        id: 'nest',
        label: '鲸尾毛绒圆窝',
        x: 3.25,
        y: 3.46,
        z: 0.312,
        yaw: 2.88, // South-SSE facing low table & TV, whale tail draped out B02 exit
        camYaw: -0.58,
        camPitch: -0.20,
        camDist: 1.42,
        standFallbackX: 1.98,
        standFallbackY: 1.88,
      },
      cushion: {
        id: 'cushion',
        label: '海盐游戏圆坐垫',
        x: 4.95,
        y: 3.60,
        z: 0.088,
        yaw: 2.15, // facing East-Southeast straight at D02 wall game TV!
        camYaw: 1.65,
        camPitch: -0.14,
        camDist: 1.48,
        standFallbackX: 4.45,
        standFallbackY: 3.35,
      },
    };
    const NEST_SIT = SEATS.nest;

    function closestOnSegment(px, py, ax, ay, bx, by) {
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
      return [ax + t * dx, ay + t * dy];
    }
    function insideConvex(px, py, hull) {
      let sign = 0;
      for (let i = 0; i < hull.length; i++) {
        const [ax, ay] = hull[i], [bx, by] = hull[(i + 1) % hull.length];
        const c = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
        if (c !== 0) {
          if (sign === 0) sign = Math.sign(c);
          else if (Math.sign(c) !== sign) return false;
        }
      }
      return true;
    }
    function wrapAngle(a) {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    }

    // Climbable furniture surface elevation (metres) so smol Dafeiyu can JUMP up onto sofa, low table, or game cushion!
    function surfaceHeightAt(x, y) {
      // B01 fluffy sherpa round nest seat
      const nestNorm = Math.hypot((x - 3.25) / 1.16, (y - 3.04) / 0.84);
      if (nestNorm < 1.0) return 0.338;
      // B04 rounded oak low rice table
      if (x >= 2.54 && x <= 3.56 && y >= 1.21 && y <= 1.89) return 0.332;
      // B05-03 blue game floor cushion
      if (Math.hypot(x - 4.95, y - 3.60) < 0.40) return 0.096;
      return 0.0;
    }

    class WalkControls {
      constructor(camera, dom, colliders) {
        this.camera = camera;
        this.dom = dom;
        this.colliders = colliders || [];
        this.extra = [];
        this.radius = 0.14;

        // Spawn smol Dafeiyu beside the low rice table & round nest
        this.pos = new THREE.Vector2(2.05, 1.95);
        this.savedStandPos = this.pos.clone();
        this.charYaw = 0.56;
        this.sitting = false;
        this.seatId = null;

        // Vertical jump & platform physics (with 85ms anticipation crouch windup before lift-off)
        this.zPos = 0.0;
        this.vz = 0.0;
        this.groundZ = 0.0;
        this.onGround = true;
        this.jumpWindup = 0.0;
        this.jumpPendingVz = 0.0;

        // Auto-walk target (when user clicks a distant prop or quick-fetch button)
        this.autoTarget = null;

        this.viewMode = 'third';
        this.followDist = 1.55;
        this.targetHeightStand = 0.40;
        this.targetHeightSit = 0.34;
        this.eye = 0.50;
        this.eyeTarget = 0.50;
        this.eyeIndex = 0;

        this.yaw = 0.36;
        this.pitch = -0.18;
        this.keys = new Set();
        this.enabled = true;
        this.locked = false;
        this.speed = 1.02;
        this.joy = null;
        this.virtualJoy = { dx: 0, dy: 0 };
        this.lookTouch = null;
        this.drag = null;
        this.dragDist = 0;
        this.moveSpeedRatio = 0;

        this.onMove = null;
        this.onLockChange = null;
        this.onSitChange = null;
        this.onJump = null;
        this.onLand = null;
        this.onAvatarUpdate = null;

        camera.rotation.order = 'YXZ';
        this._bind();
      }

      _bind() {
        const d = this.dom;
        document.addEventListener('pointerlockchange', () => {
          this.locked = document.pointerLockElement === d;
          this.onLockChange && this.onLockChange(this.locked);
        });
        document.addEventListener('mousemove', (e) => {
          if (!this.enabled) return;
          if (this.locked) {
            this.yaw += e.movementX * 0.0024;
            this.pitch = Math.max(-1.25, Math.min(1.15, this.pitch - e.movementY * 0.0024));
          } else if (this.drag && (e.buttons & 1)) {
            const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
            this.dragDist += Math.hypot(dx, dy);
            this.drag.x = e.clientX; this.drag.y = e.clientY;
            const mul = this.viewMode === 'third' ? 0.0052 : -0.0042;
            const mulY = this.viewMode === 'third' ? -0.0044 : 0.0042;
            this.yaw += dx * mul;
            this.pitch = Math.max(-1.25, Math.min(1.15, this.pitch + dy * mulY));
          }
        });
        d.addEventListener('mousedown', (e) => {
          if (e.button === 0) { this.drag = { x: e.clientX, y: e.clientY }; this.dragDist = 0; }
        });
        window.addEventListener('mouseup', () => { this.drag = null; });
        window.addEventListener('keydown', (e) => {
          if (document.body.classList.contains('sh-modal-open')) return;
          if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
          this.keys.add(e.code);
          if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
        });
        window.addEventListener('keyup', (e) => this.keys.delete(e.code));
        window.addEventListener('blur', () => this.keys.clear());

        d.addEventListener('touchstart', (e) => {
          const hasVisualJoy = document.body.classList.contains('mobile-mode');
          for (const t of e.changedTouches) {
            if (!hasVisualJoy && t.clientX < window.innerWidth * 0.35 && !this.joy) {
              this.joy = { id: t.identifier, x0: t.clientX, y0: t.clientY, dx: 0, dy: 0 };
            } else if (!this.lookTouch) {
              this.dragDist = 0;
              this.lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
            }
          }
          // CSS touch-action:none stops page pan. Keep native tap-to-click for room objects.
        }, { passive: false });
        d.addEventListener('touchmove', (e) => {
          for (const t of e.changedTouches) {
            if (this.joy && t.identifier === this.joy.id) { this.joy.dx = t.clientX - this.joy.x0; this.joy.dy = t.clientY - this.joy.y0; }
            if (this.lookTouch && t.identifier === this.lookTouch.id) {
              this.dragDist += Math.hypot(t.clientX - this.lookTouch.x, t.clientY - this.lookTouch.y);
              this.yaw += (t.clientX - this.lookTouch.x) * 0.005;
              this.pitch = Math.max(-1.25, Math.min(1.15, this.pitch - (t.clientY - this.lookTouch.y) * 0.005));
              this.lookTouch.x = t.clientX; this.lookTouch.y = t.clientY;
            }
          }
          e.preventDefault();
        }, { passive: false });
        const end = (e) => {
          for (const t of e.changedTouches) {
            if (this.joy && t.identifier === this.joy.id) this.joy = null;
            if (this.lookTouch && t.identifier === this.lookTouch.id) this.lookTouch = null;
          }
        };
        d.addEventListener('touchend', end);
        d.addEventListener('touchcancel', end);
      }

      lock() { if (this.dom.requestPointerLock) this.dom.requestPointerLock(); }

      setViewMode(vm) {
        this.viewMode = vm === 'first' ? 'first' : 'third';
        if (this.viewMode === 'third') {
          this.pitch = Math.max(-0.95, Math.min(0.65, this.pitch));
        }
        this.apply();
      }

      cycleEye() {
        this.eyeIndex = (this.eyeIndex + 1) % EYE_HEIGHTS.length;
        this.eyeTarget = EYE_HEIGHTS[this.eyeIndex].h;
        return EYE_HEIGHTS[this.eyeIndex];
      }

      eyeLabel() {
        return this.eyeIndex < 0 ? `相机 ${this.eyeTarget.toFixed(2)} m` : EYE_HEIGHTS[this.eyeIndex].label;
      }

      jump() {
        if (!this.enabled) return false;
        this.autoTarget = null;
        if (this.sitting) {
          // Hop right up out of the seat onto its surface!
          const curSeat = SEATS[this.seatId] || NEST_SIT;
          this.sitting = false;
          this.seatId = null;
          this.jumpWindup = 0.0;
          this.jumpPendingVz = 0.0;
          this.zPos = curSeat.z + 0.03;
          this.groundZ = surfaceHeightAt(this.pos.x, this.pos.y);
          this.vz = 2.65;
          this.onGround = false;
          this.onSitChange && this.onSitChange(false, null);
          this.onJump && this.onJump();
          return true;
        }
        if (!this.onGround || this.jumpWindup > 0) return false;
        // Fire onJump() immediately so the 0.00..0.10s crouch anticipation plays BEFORE lift-off,
        // then apply vz = 2.65 after 0.085s (85ms) so animation and physical takeoff stay locked!
        this.jumpWindup = 0.085;
        this.jumpPendingVz = 2.65;
        this.onJump && this.onJump();
        return true;
      }

      sitAt(spotId = 'nest') {
        const seat = SEATS[spotId] || SEATS.nest;
        this.autoTarget = null;
        if (this.sitting && this.seatId === seat.id) {
          this.setSitting(false);
          return;
        }
        if (!this.sitting) this.savedStandPos.copy(this.pos);
        this.sitting = true;
        this.seatId = seat.id;
        this.pos.set(seat.x, seat.y);
        this.zPos = seat.z;
        this.groundZ = seat.z;
        this.vz = 0;
        this.jumpWindup = 0;
        this.jumpPendingVz = 0;
        this.onGround = true;
        this.charYaw = seat.yaw;
        this.eyeTarget = seat.id === 'nest' ? 0.99 : 0.62;
        this.eyeIndex = seat.id === 'nest' ? 2 : 0;
        if (this.viewMode === 'third') {
          this.yaw = seat.camYaw;
          this.pitch = seat.camPitch;
          this.followDist = seat.camDist;
        }
        this.onSitChange && this.onSitChange(true, seat.id);
        this.apply();
      }

      setSitting(on, spotId = 'nest') {
        if (on) {
          this.sitAt(spotId);
          return;
        }
        if (!this.sitting) return;
        const prevSeat = SEATS[this.seatId] || NEST_SIT;
        this.sitting = false;
        this.seatId = null;
        const sx = this.savedStandPos.x, sy = this.savedStandPos.y;
        const [rx, ry] = this._resolve(sx, sy, prevSeat.standFallbackX, prevSeat.standFallbackY);
        this.pos.set(rx, ry);
        this.groundZ = surfaceHeightAt(rx, ry);
        this.zPos = this.groundZ;
        this.vz = 0;
        this.jumpWindup = 0;
        this.jumpPendingVz = 0;
        this.onGround = true;
        this.eyeTarget = 0.50;
        this.eyeIndex = 0;
        this.onSitChange && this.onSitChange(false, null);
        this.apply();
      }

      walkTo(tx, ty, arriveDist = 0.35, onArrive = null) {
        if (this.sitting) this.setSitting(false);
        this.autoTarget = { x: tx, y: ty, dist: arriveDist, onArrive, t: 0 };
      }

      cancelAutoWalk() {
        this.autoTarget = null;
      }

      setPose(xb, yb, zb, yaw, pitch) {
        this.pos.set(xb, yb);
        this.eye = this.eyeTarget = zb;
        this.yaw = yaw;
        this.pitch = pitch;
        this.eyeIndex = -1;
      }

      _resolve(nx, ny, ox, oy) {
        nx = Math.max(ROOM.x0 + this.radius, Math.min(ROOM.x1 - this.radius, nx));
        ny = Math.max(ROOM.y0 + this.radius, Math.min(ROOM.y1 - this.radius, ny));
        const all = this.extra.length ? this.colliders.concat(this.extra) : this.colliders;
        const aboveLowFurniture = this.zPos >= 0.24;
        for (let iter = 0; iter < 3; iter++) {
          for (const c of all) {
            // Allow jumping onto and walking atop B01/B02/B06 round nest & B04 low rice table when elevated!
            if (aboveLowFurniture && (c.code === 'B01' || c.code === 'B02' || c.code === 'B06' || c.code === 'B04')) {
              continue;
            }
            const hull = c.hull;
            if (insideConvex(ox, oy, hull)) continue;
            let best = null, bd = 1e9;
            for (let i = 0; i < hull.length; i++) {
              const [ax, ay] = hull[i], [bx, by] = hull[(i + 1) % hull.length];
              const [qx, qy] = closestOnSegment(nx, ny, ax, ay, bx, by);
              const dd = Math.hypot(nx - qx, ny - qy);
              if (dd < bd) { bd = dd; best = [qx, qy]; }
            }
            const inside = insideConvex(nx, ny, hull);
            if (inside || bd < this.radius) {
              let vx = nx - best[0], vy = ny - best[1];
              let L = Math.hypot(vx, vy);
              if (inside || L < 1e-6) { vx = -vx; vy = -vy; L = Math.max(L, 1e-6); }
              const push = inside ? (L + this.radius) : (this.radius - L);
              nx += (vx / L) * push; ny += (vy / L) * push;
            }
          }
        }
        return [nx, ny];
      }

      update(dt) {
        if (!this.enabled) return;
        let f = 0, s = 0;
        const k = this.keys;
        if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
        if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
        if (k.has('KeyD')) s += 1;
        if (k.has('KeyA')) s -= 1;
        if (k.has('ArrowLeft') || k.has('KeyQ')) this.yaw -= 1.65 * dt;
        if (k.has('ArrowRight')) this.yaw += 1.65 * dt;
        if (this.joy) {
          f += Math.max(-1, Math.min(1, -this.joy.dy / 60));
          s += Math.max(-1, Math.min(1, this.joy.dx / 60));
        }
        let vjMag = 0;
        if (this.virtualJoy && (Math.abs(this.virtualJoy.dx) > 0.02 || Math.abs(this.virtualJoy.dy) > 0.02)) {
          f += Math.max(-1, Math.min(1, -this.virtualJoy.dy));
          s += Math.max(-1, Math.min(1, this.virtualJoy.dx));
          vjMag = Math.hypot(this.virtualJoy.dx, this.virtualJoy.dy);
        }

        const run = (k.has('ShiftLeft') || k.has('ShiftRight') || vjMag > 0.88) ? 1.85 : 1.0;
        const len = Math.hypot(f, s);
        let dx = 0, dy = 0;
        let moving = false;

        if (len > 0.01) {
          this.autoTarget = null;
          if (this.sitting) this.setSitting(false);
          const v = this.speed * run * dt / Math.max(1, len);
          const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
          dx = (f * sy + s * cy) * v;
          dy = (f * cy - s * sy) * v;
          moving = true;
        } else if (this.autoTarget) {
          const at = this.autoTarget;
          at.t += dt;
          const rx = at.x - this.pos.x, ry = at.y - this.pos.y;
          const d = Math.hypot(rx, ry);
          if (d <= at.dist || at.t > 5.0) {
            const cb = at.onArrive;
            this.autoTarget = null;
            this.charYaw = Math.atan2(rx, ry);
            cb && cb();
          } else {
            const step = Math.min(d, (at.pace ?? this.speed * 1.45) * dt);
            dx = (rx / d) * step;
            dy = (ry / d) * step;
            moving = true;
          }
        }

        if (moving) {
          const ox = this.pos.x, oy = this.pos.y;
          const [nx, ny] = this._resolve(ox + dx, oy + dy, ox, oy);
          this.pos.set(nx, ny);
          const moved = Math.hypot(nx - ox, ny - oy);
          if (Math.hypot(dx, dy) > 1e-5) {
            const targetYaw = Math.atan2(dx, dy);
            const delta = wrapAngle(targetYaw - this.charYaw);
            this.charYaw = wrapAngle(this.charYaw + delta * Math.min(1, dt * 12.0));
          }
          this.moveSpeedRatio = (moved / Math.max(1e-4, dt)) / this.speed;
          this.onMove && this.onMove();
        } else {
          this.moveSpeedRatio = 0;
        }

        // Vertical gravity & climbable furniture landing
        if (!this.sitting) {
          const surfZ = surfaceHeightAt(this.pos.x, this.pos.y);
          this.groundZ = surfZ;
          if (this.jumpWindup > 0) {
            this.jumpWindup -= dt;
            if (this.jumpWindup <= 0) {
              const carryDt = Math.max(0, -this.jumpWindup);
              this.jumpWindup = 0;
              this.vz = this.jumpPendingVz || 2.65;
              this.jumpPendingVz = 0;
              this.onGround = false;
              if (carryDt > 0) {
                this.vz -= 7.8 * carryDt;
                this.zPos += this.vz * carryDt;
              }
            }
          }
          if (!this.onGround || this.zPos > surfZ + 0.005) {
            this.onGround = false;
            this.vz -= 7.8 * dt;
            this.zPos += this.vz * dt;
            if (this.zPos <= surfZ && this.vz <= 0) {
              this.zPos = surfZ;
              this.vz = 0;
              this.onGround = true;
              this.onLand && this.onLand();
            }
          } else {
            // Smooth step onto low 9.6 cm game cushion without needing to jump
            this.zPos += (surfZ - this.zPos) * Math.min(1, dt * 16.0);
          }
        }

        if (this.companionOffset && (moving || Math.abs(this.yaw - this.startYaw) > 0.15)) this.recenter = true;
        if (this.recenter) {
          this.companionOffset *= Math.exp(-dt * 5);
          if (this.companionOffset < 0.001) { this.companionOffset = 0; this.recenter = false; }
        }
        if (this.seaFrame && !this.walkingToSea) {
          this.seaFrame *= Math.exp(-dt * 5);
          if (this.seaFrame < .001) this.seaFrame = 0;
        }
        this.eye += (this.eyeTarget - this.eye) * Math.min(1, dt * 6);
        this.apply();
      }

      apply() {
        const curSeat = this.sitting ? (SEATS[this.seatId] || NEST_SIT) : null;
        const charZ = curSeat ? curSeat.z : this.zPos;
        const groundZ = curSeat ? curSeat.z : this.groundZ;
        this.onAvatarUpdate && this.onAvatarUpdate(this.pos.x, this.pos.y, charZ, this.charYaw, this.moveSpeedRatio, groundZ);

        if (this.viewMode === 'third') {
          // Slide the follow point back to the player as they leave the welcome pose.
          const offset = this.companionOffset || 0;
          const tx = this.pos.x + offset * Math.cos(this.yaw);
          const sea = this.seaFrame || 0;
          const ty = charZ + (this.sitting ? this.targetHeightSit : this.targetHeightStand) + sea * .305;
          const tz = -this.pos.y + offset * Math.sin(this.yaw);

          const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
          const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
          const dirX = -sy * cp;
          const dirY = -sp;
          const dirZ = cy * cp;

          let tMax = this.followDist + (2.47 - this.followDist) * sea;
          const pad = 0.14;
          // In front of the second clear opening the room bounds alone
          // collapse the boom to < .5 m on a turn back from the shore.
          // The opening is empty geometry. Limit the extension to its
          // centre, fading before either jamb, the head or the sill.
          let north = -ROOM.y1 + pad;
          if (dirZ < -.1 && tz < -3.88 && tx>1.96 && tx<3.22) {
            const pane = (-5.44 - tz) / dirZ;
            const x = tx + dirX * pane, y = ty + dirY * pane;
            const clear = THREE.MathUtils.smoothstep(Math.min(x-1.65,3.30-x), .14,.55)
                        * THREE.MathUtils.smoothstep(Math.min(y-.06,2.74-y), .12,.35)
                        * THREE.MathUtils.smoothstep(Math.min(tx-1.96,3.22-tx), 0,.32);
            const stop = Math.max(0, (north - tz) / dirZ);
            const spare = Math.max(0, Math.min(1.43,tMax) - stop);
            north += dirZ * spare * clear * (1-THREE.MathUtils.smoothstep(stop,.93,1.36));
          }
          const bounds = [
            [ROOM.x0 + pad, ROOM.x1 - pad, tx, dirX],
            [0.16, ROOM.z1 - 0.14, ty, dirY],
            [north, -ROOM.y0 - pad, tz, dirZ],
          ];
          for (const [lo, hi, orig, dir] of bounds) {
            if (Math.abs(dir) < 1e-5) continue;
            const tHit = dir > 0 ? (hi - orig) / dir : (lo - orig) / dir;
            if (tHit > 0.15 && tHit < tMax) tMax = tHit;
          }

          // C03 wardrobe abuts the return path to the window. Ease the
          // boom inside the doors while crossing that narrow side sector.
          let cabinetLift = 0;
          if (dirX < -.06 && tx > .71 && tx + dirX*tMax < .81) {
            const doors = (tx-.716) / -dirX;
            const depth = -tz-dirZ*doors;
            const h = ty+dirY*doors;
            const cross = THREE.MathUtils.smoothstep(depth,2.12,2.42)
                        * (1-THREE.MathUtils.smoothstep(depth,4.20,4.60))
                        * (1-THREE.MathUtils.smoothstep(h,1.29,1.58));
            const space = THREE.MathUtils.smoothstep(doors,.53,1.10);
            const room = THREE.MathUtils.smoothstep(tMax-doors,0,.36);
            tMax -= cross*space*Math.max(0,tMax-doors);
            // At arm's length, pass overhead rather than pinch into the avatar.
            cabinetLift = cross*room*Math.max(0,1.91-.74*space-ty-dirY*tMax);
          }
          this.camera.position.set(tx + dirX * tMax, ty + dirY * tMax, tz + dirZ * tMax);
          // The C01 top occupies x=.10..2, z=-5.05..-4.70. Its books, foliage
          // and model boat share room batches. Pass over them, never hide the batch.
          // Measure the boom against the front lip as well as the camera endpoint.
          const eye = this.camera.position;
          let lift = cabinetLift;
          eye.y += lift;
          if (eye.z < -4.20 && eye.y < 1.53 && Math.min(eye.x, tx) < 2.58) {
            const reach = Math.max(.001, tz - eye.z);
            const lip = THREE.MathUtils.clamp((tz + 4.685) / reach, 0, 1);
            const west = Math.min(eye.x, tx + (eye.x - tx) * lip);
            const weight = THREE.MathUtils.smoothstep(-eye.z, 4.20, 4.68)
                         * (1 - THREE.MathUtils.smoothstep(west, 2.035, 2.58));
            // The chamomile bouquet stands taller than the pot. Sample
            // the boom at its actual depth so the petals also clear the skirt.
            const vaseX = tx + (eye.x-tx)*THREE.MathUtils.clamp((tz+4.85)/reach,0,1);
            const petals = 1-THREE.MathUtils.smoothstep(Math.abs(vaseX-1.396),.12,.43);
            const rise = weight * Math.max(0,1.14+.39*petals-eye.y);
            lift += rise;
            eye.y += rise;
          }
          // Clear the flower stems when turning sideways beside C01.
          if (tz < -4.03 && tx>1.92 && tx<3.22 && eye.y<1.21) {
            const close = THREE.MathUtils.smoothstep(-tz,4.03,4.68)
                        * THREE.MathUtils.smoothstep(Math.min(tx-1.92,3.22-tx),0,.34)
                        * THREE.MathUtils.smoothstep(-eye.z,4.13,4.79);
            const rise = (1.21-eye.y)*close;
            eye.y += rise;
            lift += rise;
          }
          // No yaw/FOV change or history to unwind on the way back.
          this.camera.lookAt(tx, ty + .36 * lift, tz);
        } else {
          this.camera.position.set(this.pos.x, charZ + this.eye, -this.pos.y);
          this.camera.rotation.set(this.pitch, -this.yaw, 0, 'YXZ');
        }
      }
    }

    return { EYE_HEIGHTS, SEATS, NEST_SIT, surfaceHeightAt, wrapAngle, WalkControls };
  };
})();
