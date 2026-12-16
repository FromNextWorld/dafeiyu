// Project a small set of animated scalp vertices after Three has updated the skeletons.
(function () {
  'use strict';
  window.__t667u_mods['js/role_tags.js'] = function () {
    const THREE = window.__t667u_req('vendor/three/three.module.js');
    const hudIds = ['islandExitPill', 'prompt3d', 'shQuickDock', 'mobTopBadge', 'shRoomCounters',
      'shStatsPopover', 'toast', 'info', 'views', 'bar', 'viewname', 'mobActions', 'mobJoystick',
      'shHotspot_gallery', 'shHotspot_rice', 'shHotspot_arcade', 'shHotspot_guestbook'];

    function headSamples(avatar, host) {
      const mesh = avatar.model.getObjectByProperty('isSkinnedMesh', true);
      let head = mesh;
      if (host) avatar.model.traverse(o => { if (o.isSkinnedMesh && o.name.startsWith('dafeiyu_head_hair')) head = o; });
      if (!head) return null;
      const pos = head.geometry.attributes.position;
      if (!head.geometry.boundingBox) head.geometry.computeBoundingBox();
      const { min, max } = head.geometry.boundingBox;
      const cutoff = min.y + (max.y - min.y) * (host ? 0.53 : 0.78);
      const directions = [[0, 1, 0]];
      for (let i = 0; i < 8; i++) {
        const x = Math.cos(i * Math.PI / 4), z = Math.sin(i * Math.PI / 4);
        for (const y of [-1, 0.6, 2.5]) directions.push([x, y, z]);
      }
      const best = directions.map(() => -Infinity), indices = directions.map(() => 0);
      // Select the crown and silhouette once. Only these vertices need skinning each frame.
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y < cutoff) continue;
        const x = pos.getX(i), z = pos.getZ(i);
        for (let j = 0; j < directions.length; j++) {
          const dir = directions[j];
          const score = x * dir[0] + y * dir[1] + z * dir[2];
          if (score > best[j]) { best[j] = score; indices[j] = i; }
        }
      }
      return { head, indices: [...new Set(indices)] };
    }

    function overlaps(a, b, gap = 5) {
      return a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;
    }

    function placements(role, frame, blockers) {
      const { face, el } = role;
      if (!face) return [];
      const { width, height } = el.getBoundingClientRect();
      const x = (face.left + face.right) / 2;
      const top = face.top - height - 9;
      const xs = [x - width / 2, x - width * 0.83, x - width * 0.17, x - width - 5, x + 5];
      // When two heads line up vertically, the clear space beside the crown
      // can be closer than another row above the visitor's face.
      xs.push(face.left - width - 7, face.right + 7);
      const rows = [top, top - height - 7, top - 2 * (height + 7), face.top - height * 0.5];
      // A long bubble can have an arbitrary measured height, especially after a font swap.
      for (const rect of blockers) {
        if (rect.left < x + width && rect.right > x - width && rect.top < face.top && rect.bottom >= top - 2 * height) {
          rows.push(rect.top - height - 7);
          xs.push(rect.left - width - 7, rect.right + 7);
        }
      }
      const candidates = [];
      for (const y of rows) {
        if (face.top - y > Math.max(178, 6.5 * height)) continue;
        for (const nominal of xs) {
          const left = Math.max(frame.left + 5, Math.min(frame.right - width - 5, nominal));
          const box = { left, right: left + width, top: y, bottom: y + height };
          if (box.top < frame.top + 5 || box.bottom > frame.bottom - 5 || box.right > frame.right - 5) continue;
          if (blockers.some(b => overlaps(box, b))) continue;
          const dx = left + width / 2 - x, dy = y - top;
          if (Math.abs(dx) > Math.min(width * .65, (face.right - face.left + width) / 2 + 12)) continue;
          const drift = role.last ? Math.hypot(dx - role.last.dx, dy - role.last.dy) : 0;
          candidates.push({ ...box, dx, dy, cost: Math.abs(dx) + 1.15 * Math.abs(dy) + 0.18 * drift });
        }
      }
      return candidates.sort((a, b) => a.cost - b.cost);
    }

    // The dialogue may span both characters in portrait. Fit its actual border and tail
    // above the host, then reserve that space when choosing the two labels.
    function fitBubble(el, face, frame, blockers, labelHeight, clearLeft = 0) {
      if (!el.getClientRects().length) return null;
      const { width, height } = el.getBoundingClientRect();
      const x = Math.min(frame.right - 5 - width / 2,
        Math.max(frame.left + 5 + width / 2, clearLeft + width / 2, (face.left + face.right) / 2));
      // Keep the owner's identity directly below their speech, clear of the bubble tail.
      let bottom = face.top - 9 - labelHeight - 15;
      for (let i = 0; i <= blockers.length; i++) {
        const box = { left: x - width / 2, right: x + width / 2, top: bottom - height, bottom: bottom + 8 };
        const hit = blockers.filter(b => overlaps(box, b, 5));
        if (!hit.length && box.top >= frame.top + 5) {
          el.style.left = `${x}px`;
          const tipX = Math.max(13, Math.min(width - 13, (face.left + face.right) / 2 - box.left));
          el.style.setProperty('--host-tip', `${tipX}px`);
          // #npcBubble has translateY(-118%) relative to its own height.
          el.style.top = `${bottom + 0.18 * height}px`;
          return box;
        }
        if (!hit.length || box.top < frame.top + 5) break;
        bottom = Math.min(...hit.map(b => b.top)) - 14;
      }
      el.style.visibility = 'hidden';
      return null;
    }

    function createRoleTags(canvas, camera, roomMeshes) {
      const showNames = new URLSearchParams(location.search).get('notags') !== '1';
      const sampleCache = new WeakMap();
      const point = new THREE.Vector3(), centre = new THREE.Vector3(), direction = new THREE.Vector3();
      const ray = new THREE.Raycaster(), hits = [];
      const walls = roomMeshes.filter(o => /^(A0[1-6]|B0[1246]|C0[1-5]|D01)[-_]/.test(o.name)
        && !o.material.transparent).map(mesh => {
          mesh.updateWorldMatrix(true, false);
          if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          return { mesh, box: mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld) };
        });
      const layer = document.getElementById('roleTags'), bubble = document.getElementById('npcBubble');
      const roles = ['hostTag', 'guestTag'].map(id => ({
        el: document.getElementById(id), face: null, last: null, nextRay: -1, occluded: false, rayFrom: new THREE.Vector3(Infinity, 0, 0),
      }));
      function project(role, avatar, host, frame, time) {
        const proxy = host ? window.__HOUSE_HOST_PROXY : null;
        if (proxy && proxy.active) {
          const box = proxy.getHeadBox();
          let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
          centre.set(0, 0, 0);
          const xs = [box.min.x, box.max.x], ys = [box.min.y, box.max.y], zs = [box.min.z, box.max.z];
          for (const bx of xs) for (const by of ys) for (const bz of zs) {
            point.set(bx, by, bz);
            centre.add(point);
            point.project(camera);
            if (point.z <= -1 || point.z >= 1) return null;
            const px = frame.left + (point.x + 1) * frame.width / 2;
            const py = frame.top + (1 - point.y) * frame.height / 2;
            left = Math.min(left, px); right = Math.max(right, px);
            top = Math.min(top, py); bottom = Math.max(bottom, py);
          }
          centre.divideScalar(8);
          const x = (left + right) / 2, y = (top + bottom) / 2;
          if (x < frame.left || x > frame.right || y < frame.top || y > frame.bottom) return null;
          role.el.dataset.depth = bottom - top < 36 ? 'far' : 'near';
          return { left: left - 4, right: right + 4, top: top - 2, bottom: bottom + 4 };
        }
        if (!avatar?.root.visible || avatar.root.scale.y < 0.6) return null;
        const root = avatar.root.position;
        if (root.x < 0 || root.x > 6.6 || root.z > 0 || root.z < -5.4 || root.y < -0.1 || root.y > 2.8) return null;
        if (!sampleCache.has(avatar)) sampleCache.set(avatar, headSamples(avatar, host));
        const samples = sampleCache.get(avatar);
        if (!samples) return null;
        let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
        centre.set(0, 0, 0);
        for (const i of samples.indices) {
          samples.head.getVertexPosition(i, point).applyMatrix4(samples.head.matrixWorld);
          centre.add(point);
          point.project(camera);
          if (point.z <= -1 || point.z >= 1) return null;
          const x = frame.left + (point.x + 1) * frame.width / 2;
          const y = frame.top + (1 - point.y) * frame.height / 2;
          left = Math.min(left, x); right = Math.max(right, x);
          top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
        const x = (left + right) / 2, y = (top + bottom) / 2;
        if (x < frame.left || x > frame.right || y < frame.top || y > frame.bottom) return null;
        if (time >= role.nextRay || role.rayFrom.distanceToSquared(camera.position) > 0.012) {
          role.rayFrom.copy(camera.position);
          centre.divideScalar(samples.indices.length);
          direction.subVectors(centre, camera.position);
          ray.far = direction.length() - 0.07;
          ray.set(camera.position, direction.normalize());
          role.occluded = walls.some(({mesh, box}) => {
            if ((!mesh.visible && !mesh.userData.batched) || !ray.ray.intersectsBox(box)) return false;
            hits.length = 0;
            ray.intersectObject(mesh, false, hits);
            return hits.length > 0;
          });
          role.nextRay = time + 0.15;
        }
        if (role.occluded) return null;
        role.el.dataset.depth = bottom - top < 36 ? 'far' : 'near';
        return { left: left - 4, right: right + 4, top: top - 2, bottom: bottom + 4 };
      }

      return function updateTags(enabled, host, guest, time, watchingSea) {
        layer.hidden = !enabled || !showNames;
        if (!enabled) { bubble.style.visibility = ''; return; }
        if (document.body.classList.contains('sh-modal-open')) return;
        const rect = canvas.getBoundingClientRect();
        const frame = { left: rect.left + canvas.clientLeft, top: rect.top + canvas.clientTop,
          width: canvas.clientWidth, height: canvas.clientHeight };
        frame.right = frame.left + frame.width; frame.bottom = frame.top + frame.height;
        roles[0].face = project(roles[0], host, true, frame, time);
        roles[1].face = project(roles[1], guest, false, frame, time);
        bubble.style.visibility = roles[0].face ? '' : 'hidden';
        const blockers = roles.map(role => role.face).filter(Boolean);
        // Keep the owner's badge off the visitor's hair, back, apron and legs as well.
        const head = roles[1].face;
        if (head) {
          point.copy(guest.root.position).project(camera);
          const footX = frame.left + (point.x + 1) * frame.width / 2;
          const footY = frame.top + (1 - point.y) * frame.height / 2;
          const radius = Math.max((head.right - head.left) * .52, (footY - head.top) * .20);
          blockers.push({ left: footX - radius, right: footX + radius, top: head.bottom - 5, bottom: footY });
        }
        for (const id of hudIds) {
          const el = document.getElementById(id);
          if (!el || !el.getClientRects().length) continue;
          const r = el.getBoundingClientRect();
          if (r.width && r.height) blockers.push(r);
        }
        if (roles[0].face && bubble.getClientRects().length) {
          // Keep the lighthouse legible during the invitation. The badge stays at
          // the crown, only the dialogue needs to clear the lantern and tower.
          let avoid=blockers;
          if(watchingSea){
            point.set(6.82,5.1,-27).project(camera);
            if(point.z>0 && point.z<1){
              const x=frame.left+(point.x+1)*frame.width/2;
              const y=frame.top+(1-point.y)*frame.height/2;
              const span=frame.height*.031;
              avoid=blockers.concat({left:x-span,right:x+span,top:y,bottom:y+span*6.4});
            }
          }
          // At the window, fit the line beside the taller visitor before trying a higher row.
          const lowerBound = watchingSea && head && head.right < roles[0].face.left ? head.right + 12 : 0;
          let r=fitBubble(bubble,roles[0].face,frame,avoid,roles[0].el.getBoundingClientRect().height,lowerBound);
          if(!r && avoid!==blockers){
            bubble.style.visibility='';
            r=fitBubble(bubble,roles[0].face,frame,blockers,roles[0].el.getBoundingClientRect().height);
          }
          if (r) blockers.push(r);
        }

        if (!showNames) return;
        // Pick the pair together so an ambiguous host position can yield to the visitor's only slot.
        const [a, b] = roles.map(role => [...placements(role, frame, blockers), null]);
        let best = Infinity, selected = [null, null];
        for (const hostBox of a) for (const guestBox of b) {
          if (hostBox && guestBox && overlaps(hostBox, guestBox, 7)) continue;
          const score = (hostBox?.cost ?? 10000) + (guestBox?.cost ?? 10000);
          if (score < best) { best = score; selected = [hostBox, guestBox]; }
        }
        roles.forEach((role, i) => {
          const box = selected[i];
          role.last = box;
          role.el.style.visibility = box ? 'visible' : 'hidden';
          if (box) {
            role.el.style.setProperty('--tip', `${Math.max(12, Math.min(box.right - box.left - 12, (role.face.left + role.face.right) / 2 - box.left))}px`);
            role.el.style.transform = `translate(${Math.round(box.left)}px, ${Math.round(box.top)}px)`;
          }
        });
      };
    }
    return { createRoleTags };
  };
})();
