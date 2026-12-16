// Per-house 3D customization manager:
//   - 3 Host Avatar modes: standard_3d | standee_25d (with optional client white-bg removal) | custom_glb
//   - 4 Photo Wall slots (C01 shelf oak frame + 3 room oak frames, auto-restores default when empty)
//   - 4 Safe Custom Furniture Slots inside houseCustomGroup (sofa_spot, desk_spot, rug_spot, window_spot)
//   - Full GPU/CPU memory disposal via disposeHouseCustomAssets() on house switch or exit to panorama
(function () {
  'use strict';

  window.__t667u_mods['js/house_decor_3d.js'] = function () {
    const THREE = window.__t667u_req('vendor/three/three.module.js');
    const { GLTFLoader } = window.__t667u_req('vendor/three/addons/loaders/GLTFLoader.js');

    const HOST_POS = [2.00, 0.009, -1.96];
    const HOST_FACING_YAW = Math.atan2(1.54 - HOST_POS[0], -1.68 - HOST_POS[2]); // face visitor spot

    const PROP_SLOTS = {
      rug_spot: { pos: [2.62, 0.009, -2.06], defaultRotY: 0.28, label: '地毯边' },
      sofa_spot: { pos: [1.74, 0.009, -2.95], defaultRotY: 0.55, label: '圆窝旁' },
      desk_spot: { pos: [3.82, 0.0, -1.55], defaultRotY: -0.45, label: '书桌旁' },
      window_spot: { pos: [4.65, 0.0, -4.72], defaultRotY: 0.0, label: '窗边看海处' },
    };

    const PHOTO_SLOTS = [
      // Slot 0 overlays existing C01 oak bookshelf frame (P0157-06b_sea_print)
      { pos: [1.10, 0.704, -4.988], rotY: 0, width: 0.22, height: 0.26, overlaysSeaPrint: true },
      // Slot 1 on East wall right of north window (visible on entry pan)
      { pos: [6.582, 1.46, -4.38], rotY: -Math.PI / 2, width: 0.44, height: 0.34, overlaysSeaPrint: false },
      // Slot 2 on East wall south of TV
      { pos: [6.582, 1.42, -1.42], rotY: -Math.PI / 2, width: 0.44, height: 0.34, overlaysSeaPrint: false },
      // Slot 3 on West wall north of rice counter
      { pos: [0.018, 1.46, -1.20], rotY: Math.PI / 2, width: 0.44, height: 0.34, overlaysSeaPrint: false },
    ];

    function disposeMaterial(mat) {
      if (!mat) return;
      const list = Array.isArray(mat) ? mat : [mat];
      for (const m of list) {
        if (!m) continue;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) {
          if (m[k] && typeof m[k].dispose === 'function') {
            m[k].dispose();
            m[k] = null;
          }
        }
        if (m.uniforms) {
          for (const u of Object.values(m.uniforms)) {
            if (u && u.value && u.value.isTexture) {
              u.value.dispose();
              u.value = null;
            }
          }
        }
        if (typeof m.dispose === 'function') m.dispose();
      }
    }

    function disposeObjectTree(root) {
      if (!root) return;
      root.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') {
          obj.geometry.dispose();
        }
        if (obj.material) {
          disposeMaterial(obj.material);
        }
      });
    }

    function makeSoftGroundShadow(radius = 0.22) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
      g.addColorStop(0.0, 'rgba(14, 28, 52, 0.56)');
      g.addColorStop(0.55, 'rgba(20, 36, 62, 0.26)');
      g.addColorStop(1.0, 'rgba(20, 36, 62, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), mat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.004;
      disc.renderOrder = 2;
      return disc;
    }

    async function loadImageTex(url, removeWhiteBg = false) {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error('图片加载失败 ' + res.status);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.src = objUrl;
      await img.decode();
      URL.revokeObjectURL(objUrl);

      if (!removeWhiteBg) {
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        return { tex, aspect: (img.naturalWidth || 1) / Math.max(1, img.naturalHeight || 1) };
      }

      const w = img.naturalWidth || 512;
      const h = img.naturalHeight || 512;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      const im = ctx.getImageData(0, 0, w, h);
      const d = im.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);
        if (minC > 226 && (maxC - minC) < 26) {
          const lum = (r + g + b) / 3;
          const alpha = lum > 244 ? 0 : Math.round(d[i + 3] * (244 - lum) / 18);
          d[i + 3] = Math.max(0, Math.min(255, alpha));
        }
      }
      ctx.putImageData(im, 0, 0);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;
      return { tex, aspect: w / Math.max(1, h) };
    }

    function normalizeGlbMaterials(root) {
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          if (typeof m.metalness === 'number') m.metalness = Math.min(m.metalness, 0.20);
          if (typeof m.roughness === 'number') m.roughness = Math.max(m.roughness, 0.45);
          if ('envMapIntensity' in m) m.envMapIntensity = 0;
          if (m.color && m.color.r < 0.08 && m.color.g < 0.08 && m.color.b < 0.08 && !m.map) {
            m.color.setHex(0x6e8fb5);
          }
          m.needsUpdate = true;
        }
      });
    }

    function createHouseDecor3D({ scene, gltfScene, avatar, chibiNpc }) {
      const houseCustomGroup = new THREE.Group();
      houseCustomGroup.name = 'House_Custom_Group';
      scene.add(houseCustomGroup);

      // Find default sea print on C01 bookshelf so we can toggle it cleanly without modifying shared materials
      let defaultSeaPrint = null;
      gltfScene.traverse((o) => {
        if (o.isMesh && o.name.startsWith('P0157-06b')) {
          defaultSeaPrint = o;
        }
      });

      let currentHouseId = '001';
      let currentAvatarType = 'standard_3d';
      let loadVersion = 0;
      let mixers = [];
      let animatedNodes = [];
      let activeProxyRoot = null;
      let activeHeadHeight = 0.66;
      let elapsed = 0;

      function syncHostProxy() {
        if (currentAvatarType === 'standard_3d' || !activeProxyRoot) {
          window.__HOUSE_HOST_PROXY = null;
          return;
        }
        window.__HOUSE_HOST_PROXY = {
          active: true,
          getHeadBox: () => {
            const p = activeProxyRoot.position;
            const h = activeHeadHeight;
            return new THREE.Box3(
              new THREE.Vector3(p.x - 0.14, p.y + h * 0.62, p.z - 0.14),
              new THREE.Vector3(p.x + 0.14, p.y + h, p.z + 0.14),
            );
          },
          getAnchorPos: () => new THREE.Vector3(
            activeProxyRoot.position.x,
            activeProxyRoot.position.y + activeHeadHeight * 0.85,
            activeProxyRoot.position.z,
          ),
        };
      }

      function applyAvatarVisibility() {
        const isStd = currentAvatarType === 'standard_3d';
        if (avatar && avatar.model) avatar.model.visible = isStd;
        if (avatar && avatar.shadow) avatar.shadow.visible = isStd;
      }

      function disposeHouseCustomAssets() {
        loadVersion++;
        for (const m of mixers) {
          try { m.stopAllAction(); } catch {}
        }
        mixers = [];
        animatedNodes = [];
        activeProxyRoot = null;
        window.__HOUSE_HOST_PROXY = null;

        while (houseCustomGroup.children.length > 0) {
          const child = houseCustomGroup.children[0];
          houseCustomGroup.remove(child);
          disposeObjectTree(child);
        }

        if (defaultSeaPrint) defaultSeaPrint.visible = true;
        currentAvatarType = 'standard_3d';
        applyAvatarVisibility();
        window.__POSTCARD_CUSTOM_PHOTOS = null;
      }

      async function loadGlbAsset(url) {
        const dec = await window.__getMeshoptDecoder();
        const loader = new GLTFLoader();
        if (dec) loader.setMeshoptDecoder(dec);
        return loader.loadAsync(url);
      }

      function mountPhotoFrame(photoUrl, slotCfg, version) {
        return loadImageTex(photoUrl, false).then(({ tex }) => {
          if (version !== loadVersion) {
            tex.dispose();
            return;
          }
          if (slotCfg.overlaysSeaPrint && defaultSeaPrint) {
            defaultSeaPrint.visible = false;
          }
          const frameGroup = new THREE.Group();
          frameGroup.name = 'House_Photo_Frame';
          frameGroup.position.set(slotCfg.pos[0], slotCfg.pos[1], slotCfg.pos[2]);
          frameGroup.rotation.y = slotCfg.rotY;

          const border = new THREE.Mesh(
            new THREE.BoxGeometry(slotCfg.width + 0.044, slotCfg.height + 0.044, 0.022),
            new THREE.MeshBasicMaterial({ color: 0xd19e67 }),
          );
          frameGroup.add(border);

          const mat = new THREE.MeshBasicMaterial({ map: tex });
          const art = new THREE.Mesh(new THREE.PlaneGeometry(slotCfg.width, slotCfg.height), mat);
          art.position.z = 0.013;
          frameGroup.add(art);

          houseCustomGroup.add(frameGroup);
        }).catch((err) => {
          console.warn('[house_decor_3d] photo load error:', err);
        });
      }

      function mountStandee(standeeUrl, removeWhiteBg, version) {
        return loadImageTex(standeeUrl, removeWhiteBg).then(({ tex, aspect }) => {
          if (version !== loadVersion) {
            tex.dispose();
            return;
          }
          const pivot = new THREE.Group();
          pivot.name = 'House_Host_Standee25D';
          pivot.position.set(HOST_POS[0], HOST_POS[1], HOST_POS[2]);
          pivot.rotation.y = HOST_FACING_YAW;

          const height = 0.66;
          const width = Math.max(0.30, Math.min(0.76, height * aspect));

          // Acrylic stand base
          const base = new THREE.Mesh(
            new THREE.CylinderGeometry(width * 0.34, width * 0.38, 0.014, 28),
            new THREE.MeshBasicMaterial({ color: 0xe6f2ff, transparent: true, opacity: 0.85 }),
          );
          base.position.y = 0.007;
          pivot.add(base);

          const shadow = makeSoftGroundShadow(Math.max(0.18, width * 0.36));
          pivot.add(shadow);

          const cardMat = new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            alphaTest: 0.08,
            side: THREE.DoubleSide,
          });
          const card = new THREE.Mesh(new THREE.PlaneGeometry(width, height), cardMat);
          card.position.y = height * 0.5 + 0.016;
          pivot.add(card);

          houseCustomGroup.add(pivot);
          activeProxyRoot = pivot;
          activeHeadHeight = height + 0.03;
          animatedNodes.push({
            kind: 'standee',
            node: card,
            baseY: card.position.y,
            pivot,
          });
          syncHostProxy();
        }).catch((err) => {
          console.warn('[house_decor_3d] standee load error:', err);
          currentAvatarType = 'standard_3d';
          applyAvatarVisibility();
          syncHostProxy();
        });
      }

      function mountCustomAvatarGlb(cfg, version) {
        return loadGlbAsset(cfg.url).then((gltf) => {
          if (version !== loadVersion) {
            disposeObjectTree(gltf.scene);
            return;
          }
          const pivot = new THREE.Group();
          pivot.name = 'House_Host_CustomGLB';
          pivot.position.set(HOST_POS[0], HOST_POS[1], HOST_POS[2]);
          pivot.rotation.y = HOST_FACING_YAW + (Number(cfg.rotY) || 0);

          const model = gltf.scene;
          normalizeGlbMaterials(model);
          model.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(model);
          const size = box.getSize(new THREE.Vector3());
          const userScale = Math.max(0.3, Math.min(2.2, Number(cfg.scale) || 1.0));
          const targetH = 0.65 * userScale;
          const s = targetH / Math.max(0.05, size.y);
          model.scale.setScalar(s);
          model.position.set(
            -((box.min.x + box.max.x) * 0.5) * s,
            -box.min.y * s,
            -((box.min.z + box.max.z) * 0.5) * s,
          );
          pivot.add(model);
          pivot.add(makeSoftGroundShadow(0.22 * userScale));
          houseCustomGroup.add(pivot);

          if (gltf.animations && gltf.animations.length > 0) {
            const mixer = new THREE.AnimationMixer(model);
            const clip = gltf.animations.find((c) => /idle/i.test(c.name)) || gltf.animations[0];
            mixer.clipAction(clip).play();
            mixers.push(mixer);
          } else {
            animatedNodes.push({ kind: 'breath', node: model, baseY: model.position.y });
          }

          activeProxyRoot = pivot;
          activeHeadHeight = targetH + 0.04;
          syncHostProxy();
        }).catch((err) => {
          console.warn('[house_decor_3d] custom avatar glb failed:', err);
          currentAvatarType = 'standard_3d';
          applyAvatarVisibility();
          syncHostProxy();
        });
      }

      function mountCustomPropGlb(propCfg, version) {
        const slotCfg = PROP_SLOTS[propCfg.slot] || PROP_SLOTS.rug_spot;
        return loadGlbAsset(propCfg.url).then((gltf) => {
          if (version !== loadVersion) {
            disposeObjectTree(gltf.scene);
            return;
          }
          const pivot = new THREE.Group();
          pivot.name = `House_Prop_${propCfg.slot}`;
          pivot.position.set(slotCfg.pos[0], slotCfg.pos[1], slotCfg.pos[2]);
          pivot.rotation.y = (slotCfg.defaultRotY || 0) + (Number(propCfg.rotY) || 0);

          const model = gltf.scene;
          normalizeGlbMaterials(model);
          model.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(model);
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(0.05, size.x, size.y, size.z);
          const userScale = Math.max(0.25, Math.min(2.5, Number(propCfg.scale) || 1.0));
          const s = (0.38 * userScale) / maxDim;
          model.scale.setScalar(s);
          model.position.set(
            -((box.min.x + box.max.x) * 0.5) * s,
            -box.min.y * s,
            -((box.min.z + box.max.z) * 0.5) * s,
          );
          pivot.add(model);
          pivot.add(makeSoftGroundShadow(0.20 * userScale));
          houseCustomGroup.add(pivot);

          if (gltf.animations && gltf.animations.length > 0) {
            const mixer = new THREE.AnimationMixer(model);
            mixer.clipAction(gltf.animations[0]).play();
            mixers.push(mixer);
          }
        }).catch((err) => {
          console.warn('[house_decor_3d] custom prop glb failed:', propCfg.slot, err);
        });
      }

      async function applyHouseConfig(house) {
        disposeHouseCustomAssets();
        if (!house) return;
        const version = ++loadVersion;
        currentHouseId = house.id || '001';

        // Update host tag text immediately
        const hostTagEl = document.getElementById('hostTag');
        if (hostTagEl) {
          hostTagEl.textContent = `🏠 #${currentHouseId} · ${house.fishName || '大肥鱼'}`;
        }

        // Determine avatar mode
        const wantType = house.avatarType || 'standard_3d';
        if (wantType === 'standee_25d' && house.standeeUrl) {
          currentAvatarType = 'standee_25d';
          applyAvatarVisibility();
          await mountStandee(house.standeeUrl, Boolean(house.standeeRemoveBg), version);
        } else if (wantType === 'custom_glb' && house.customAvatar && house.customAvatar.url) {
          currentAvatarType = 'custom_glb';
          applyAvatarVisibility();
          await mountCustomAvatarGlb(house.customAvatar, version);
        } else {
          currentAvatarType = 'standard_3d';
          applyAvatarVisibility();
          syncHostProxy();
        }

        // Re-check version before loading props & photos
        if (version !== loadVersion) return;

        // Photo Wall (up to 4)
        const photos = Array.isArray(house.photoWall) ? house.photoWall.slice(0, 4) : [];
        window.__POSTCARD_CUSTOM_PHOTOS = photos.length ? photos : null;
        const tasks = [];
        for (let i = 0; i < photos.length; i++) {
          if (photos[i] && PHOTO_SLOTS[i]) {
            tasks.push(mountPhotoFrame(photos[i], PHOTO_SLOTS[i], version));
          }
        }

        // Custom 3D Furniture Props
        const props = Array.isArray(house.customProps) ? house.customProps : [];
        for (const p of props) {
          if (p && p.url) {
            tasks.push(mountCustomPropGlb(p, version));
          }
        }

        if (tasks.length) {
          await Promise.allSettled(tasks);
        }
      }

      function update(dt) {
        elapsed += dt;
        for (const m of mixers) {
          m.update(dt);
        }
        for (const item of animatedNodes) {
          if (item.kind === 'standee') {
            item.node.position.y = item.baseY + Math.sin(elapsed * 2.1) * 0.011;
            item.node.scale.y = 1.0 + Math.sin(elapsed * 2.1 + 0.5) * 0.015;
            item.pivot.rotation.y = HOST_FACING_YAW + Math.sin(elapsed * 0.9) * 0.05;
          } else if (item.kind === 'breath') {
            item.node.position.y = item.baseY + Math.sin(elapsed * 2.2) * 0.010;
          }
        }
      }

      return {
        houseCustomGroup,
        applyHouseConfig,
        disposeHouseCustomAssets,
        applyAvatarVisibility,
        update,
        isStandardAvatar: () => currentAvatarType === 'standard_3d',
        getCurrentHouseId: () => currentHouseId,
        getStats: () => ({
          houseId: currentHouseId,
          avatarType: currentAvatarType,
          customChildren: houseCustomGroup.children.length,
        }),
      };
    }

    return { createHouseDecor3D, PROP_SLOTS };
  };
})();
