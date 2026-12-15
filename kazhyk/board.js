"use strict";

(function () {
  const horseColors = [0xe3bd88, 0x8e5c3c];
  const horseStart = -5;
  const laneZ = [-1.76, -.20];
  const stepLength = .96;
  const positionFor = (step) => horseStart + step * stepLength;

  function makeFlatBoard(container) {
    const field = document.createElement("div");
    field.className = "flat-board";
    const tokens = [0, 1].map((player) => {
      const row = document.createElement("div");
      row.className = "flat-lane";
      const token = document.createElement("b");
      token.className = player ? "flat-token teal" : "flat-token";
      token.textContent = "♞";
      row.append(token);
      field.append(row);
      return token;
    });
    const trail = document.createElement("div");
    trail.className = "flat-trail";
    trail.setAttribute("aria-hidden", "true");
    for (let step = 1; step <= 10; step++) {
      const marker = document.createElement("i");
      marker.style.left = `${4 + step * 9.2}%`;
      trail.append(marker);
    }
    field.insertBefore(trail, field.children[1]);
    const row = document.createElement("div");
    row.className = "flat-bones";
    const pieces = Array.from({length: 4}, () => {
      const piece = document.createElement("i");
      row.append(piece);
      return piece;
    });
    field.append(row);
    container.append(field);
    return {
      aimLine({angle, power}) {
        const x = container.clientWidth * .76;
        const y = container.clientHeight * .74;
        const distance = container.clientWidth * (.10 + .28 * power);
        return [x, y, x - Math.cos(angle) * distance, y + Math.sin(angle) * distance * .7];
      },
      reset() {
        for (const token of tokens) token.style.left = "4%";
        for (const piece of pieces) piece.classList.remove("chosen");
      },
      async roll(onImpact, onEdge, player, aim) {
        row.classList.add("tumbling");
        const toss = window.KazhykPhysics.createToss(window.CANNON, window.KazhykArt.bone, Math.random, undefined, onEdge, aim);
        while (!toss.step()) { /* Solve to rest before drawing the result. */ }
        const faces = toss.faces();
        await new Promise(resolve => setTimeout(resolve, 440));
        row.classList.remove("tumbling");
        pieces.forEach((piece, i) => piece.classList.toggle("chosen", faces[i] === 0));
        onImpact(5);
        return faces;
      },
      highlight(faces, bonus) {
        pieces.forEach((piece, i) => piece.classList.toggle("chosen", bonus || faces[i] === 0));
      },
      async move(player, before, after) {
        if (before === after) return;
        tokens[player].style.left = `${4 + after * 9.2}%`;
        await new Promise(resolve => setTimeout(resolve, 410));
      }
    };
  }

  function artGeometry(T, model, includeColor = true) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(model.positions, 3));
    if (includeColor) geometry.setAttribute("color", new T.Float32BufferAttribute(model.colors, 3));
    geometry.setIndex(model.triangles);
    geometry.computeVertexNormals();
    return geometry;
  }

  function boneMaterial(T) {
    return new T.MeshPhysicalMaterial({
      color: 0xffffff, vertexColors: true, roughness: .37, clearcoat: .29,
      clearcoatRoughness: .34, metalness: 0
    });
  }

  function makeBoard(container) {
    const T = window.THREE;
    const art = window.KazhykArt;
    const physics = window.KazhykPhysics;
    const C = window.CANNON;
    if (!T) return makeFlatBoard(container);
    let renderer;
    try {
      renderer = new T.WebGLRenderer({antialias: true, alpha: true});
    } catch (error) {
      return makeFlatBoard(container);
    }
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-7, 7, 4, -4, .1, 100);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stepDuration = reducedMotion ? 125 : 225;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.domElement.setAttribute("aria-hidden", "true");
    container.append(renderer.domElement);

    scene.add(new T.HemisphereLight(0xffeed9, 0x88715d, 1.8));
    const key = new T.DirectionalLight(0xffe6c6, 2.85);
    key.position.set(-5.4, 8, 5);
    key.castShadow = true;
    const shadowSize = reducedMotion || container.clientWidth < 650 ? 768 : 1280;
    key.shadow.mapSize.set(shadowSize, shadowSize);
    Object.assign(key.shadow.camera, {left: -7.5, right: 7.5, top: 6, bottom: -6, far: 30});
    key.shadow.normalBias = .018;
    key.shadow.bias = -.00012;
    scene.add(key);
    const rim = new T.DirectionalLight(0xcfe8e2, .75);
    rim.position.set(6, 4, -6);
    scene.add(rim);

    const mat = (color, roughness = .79) => new T.MeshStandardMaterial({color, roughness});
    function mesh(geometry, material, parent, x = 0, y = 0, z = 0, casts = false) {
      const body = new T.Mesh(geometry, material);
      body.position.set(x, y, z);
      body.castShadow = casts;
      body.receiveShadow = true;
      parent.add(body);
      return body;
    }
    function box(parent, material, width, height, depth, x, y, z, casts = false) {
      return mesh(new T.BoxGeometry(width,height,depth), material, parent, x, y, z, casts);
    }
    function floorPlane(material, width, depth, x, z, y) {
      const item = mesh(new T.PlaneGeometry(width, depth), material, scene, x, y, z);
      item.rotation.x = -Math.PI / 2;
      return item;
    }
    function threadTexture() {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 128;
      const ctx = canvas.getContext("2d");
      const data = ctx.createImageData(128, 128);
      let seed = 277;
      for (let i = 0; i < data.data.length; i += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const shade = 110 + (seed >>> 26) + (i % 16) * 3;
        data.data[i] = data.data[i + 1] = data.data[i + 2] = shade;
        data.data[i + 3] = 255;
      }
      ctx.putImageData(data, 0, 0);
      const texture = new T.CanvasTexture(canvas);
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.repeat.set(16, 10);
      return texture;
    }

    const feltEdge = mat(0x4c1b19);
    const wool = new T.MeshStandardMaterial({color:0xffffff, roughness:.99, bumpMap:threadTexture(), bumpScale:.033});
    const ground = mat(0x4e4c35);
    floorPlane(ground,70,70,0,0,-.17);
    new T.TextureLoader().load(art.ground, texture => {
      texture.colorSpace = T.SRGBColorSpace;
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      texture.wrapS = texture.wrapT = T.MirroredRepeatWrapping;
      texture.repeat.set(5.2, 8.5);
      texture.offset.set(.36, .12);
      ground.map = texture;
      ground.color.set(0xa6ae9b);
      ground.roughness = 1;
      ground.needsUpdate = true;
      needsRender = true;
    });
    box(scene, feltEdge, 12.86, .16, 7.43, 0, -.081, 0, true);
    floorPlane(wool, 12.8, 7.36, 0, 0, .002);
    new T.TextureLoader().load(art.rug, texture => {
      texture.colorSpace = T.SRGBColorSpace;
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      wool.map = texture;
      wool.needsUpdate = true;
      needsRender = true;
    });

    const contact = document.createElement("canvas");
    contact.width = 256;
    contact.height = 144;
    const amb = contact.getContext("2d");
    const pixels = amb.createImageData(contact.width,contact.height);
    for(let y=0;y<contact.height;y++){
      for(let x=0;x<contact.width;x++){
        const spreadX=Math.max(0,Math.abs((x+.5)/contact.width-.5)-.448)*21;
        const spreadY=Math.max(0,Math.abs((y+.5)/contact.height-.5)-.421)*15;
        const index=(y*contact.width+x)*4;
        pixels.data[index]=12;
        pixels.data[index+1]=20;
        pixels.data[index+2]=9;
        pixels.data[index+3]=Math.round(93*(1-Math.min(1,Math.hypot(spreadX,spreadY)))**2);
      }
    }
    amb.putImageData(pixels,0,0);
    const contactTexture = new T.CanvasTexture(contact);
    contactTexture.colorSpace = T.SRGBColorSpace;
    const shadowMaterial = new T.MeshBasicMaterial({map:contactTexture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
    floorPlane(shadowMaterial,14.25,8.75,0,0,-.165);

    const sculpt = art.horse;
    const horseBody = artGeometry(T, sculpt.body);
    const horseTrim = artGeometry(T, sculpt.trim);
    const horseEyes = artGeometry(T, sculpt.eyes);
    const horseLimbs = sculpt.legs.map(({leg, hoof}) => [artGeometry(T, leg), artGeometry(T, hoof)]);
    const black = mat(0x2b2218,.32);
    function makeHorse(player) {
      const token = new T.Group();
      const animal = new T.Group();
      const wood = new T.MeshPhysicalMaterial({color:horseColors[player], vertexColors:true, roughness:.44, clearcoat:.19});
      const dark = new T.MeshPhysicalMaterial({color:player ? 0x563423 : 0x93724b, vertexColors:true, roughness:.48, clearcoat:.16});
      const saddle = mat(player ? 0x609a91 : 0xab5d41,.84);
      const stand = mesh(new T.CylinderGeometry(.37,.45,.095,40),mat(player ? 0x563423 : 0x93724b,.52),token,0,.052,0,true);
      stand.scale.set(1,1,.70);
      const rim = mesh(new T.CylinderGeometry(.376,.388,.019,40),saddle,token,0,.082,0,true);
      rim.scale.set(1,1,.70);
      token.add(animal);
      mesh(horseBody,wood,animal,0,0,0,true);
      mesh(horseTrim,dark,animal,0,0,0,true);
      mesh(horseEyes,black,animal,0,0,0,true);
      const blanket = mesh(new T.SphereGeometry(1,30,16),saddle,animal,-.075,.775,0,true);
      blanket.scale.set(.143,.065,.163);
      const lining = mesh(new T.SphereGeometry(1,24,12),mat(player ? 0x2d605d : 0x79402c,.72),animal,-.083,.787,0,true);
      lining.scale.set(.101,.046,.128);
      const legs = horseLimbs.map(([limb,hoof],i) => {
        const joint = new T.Group();
        joint.position.fromArray(sculpt.legs[i].leg.center);
        mesh(limb,wood,joint,0,0,0,true);
        mesh(hoof,dark,joint,0,0,0,true);
        animal.add(joint);
        return joint;
      });
      animal.scale.setScalar(1.05);
      token.position.set(horseStart,.032,laneZ[player]);
      scene.add(token);
      return {token,animal,legs};
    }
    const horses = [makeHorse(0),makeHorse(1)];

    const bone = artGeometry(T, art.bone);
    const ivory = boneMaterial(T);
    const dice = Array.from({length:4}, (_,i) => {
      const piece = mesh(bone,ivory,scene,-2.16 + 1.43 * i,.35,1.97,true);
      piece.scale.setScalar(physics.Scale);
      const disk = floorPlane(new T.MeshBasicMaterial({color:0xf2bc74,transparent:true,opacity:.85,side:T.DoubleSide}),
        1, 1, piece.position.x, 1.97, .024);
      disk.geometry.dispose();
      disk.geometry = new T.RingGeometry(.54,.572,48);
      disk.visible = false;
      return {piece,disk};
    });

    const handGeo = artGeometry(T, art.hand);
    handGeo.setAttribute("normal", new T.Float32BufferAttribute(art.hand.normals, 3));
    handGeo.morphAttributes.position = [new T.Float32BufferAttribute(art.hand.curled, 3)];
    handGeo.morphAttributes.normal = [new T.Float32BufferAttribute(art.hand.curledNormals, 3)];
    const handGroup = new T.Group();
    scene.add(handGroup);
    const skin = new T.MeshPhysicalMaterial({
      vertexColors:true, roughness:.68, clearcoat:.045, sheen:.19, sheenColor:0xd4977c, sheenRoughness:.82
    });
    const hand = mesh(handGeo, skin, handGroup, 0,0,0,true);
    const sleeve = makeSleeve();
    handGroup.visible=false;

    function makeSleeve() {
      const along = 46;
      const around = 24;
      const vertexCount = (along + 1) * (around + 1);
      const positions = new Float32Array(vertexCount * 3);
      const colors = new Float32Array(vertexCount * 3);
      const uv = new Float32Array(vertexCount * 2);
      const indices = [];
      for (let ring = 0; ring < along; ring++) {
        for (let j = 0; j < around; j++) {
          const a = ring * (around + 1) + j;
          const b = a + around + 1;
          indices.push(a, a+1, b, a+1, b+1, b);
        }
      }
      const geometry = new T.BufferGeometry();
      geometry.setAttribute("position",new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
      geometry.setAttribute("color",new T.BufferAttribute(colors,3).setUsage(T.DynamicDrawUsage));
      geometry.setAttribute("uv",new T.BufferAttribute(uv,2));
      geometry.setIndex(indices);

      const fabric = new T.MeshStandardMaterial({vertexColors:true, roughness:.97, bumpMap:threadTexture(), bumpScale:.014});
      const garment = mesh(geometry,fabric,scene,0,0,0,true);
      // The upper end stays beyond the viewport as the wrist and hand move.
      garment.frustumCulled = false;
      garment.visible = false;
      const bases = [new T.Color(0x974f35),new T.Color(0x38666b)];
      const stitching = [new T.Color(0xdcb481),new T.Color(0x9fcbc0)];
      const anchor = new T.Vector3();
      const p1 = new T.Vector3();
      const p2 = new T.Vector3();
      const end = new T.Vector3();
      const center = new T.Vector3();
      const tangent = new T.Vector3();
      const across = new T.Vector3();
      const top = new T.Vector3();
      const point = new T.Vector3();
      const up = new T.Vector3(0,1,0);
      const curve = new T.CubicBezierCurve3(anchor,p1,p2,end);
      let player = 0;
      let gripLength = 0;
      let configured = false;

      function shade(position) {
        const seam = position > .07 && position < .126 || position > .28 && position < .32;
        if (seam) return stitching[player];
        return bases[player];
      }
      return {
        show(value) { garment.visible = value; },
        select(which) { player = which; configured = false; },
        follow(wrist, farRight) {
          anchor.set(.075,.023,-.082).applyQuaternion(wrist.quaternion).add(wrist.position);
          p1.set(1.08,.04,.32).applyQuaternion(wrist.quaternion).add(anchor);
          end.set(Math.max(farRight,anchor.x + 5),wrist.position.y + .68,wrist.position.z + 4.65);
          p2.copy(end).add(new T.Vector3(-3.55,-.17,-2.36));
          const span = end.x - anchor.x;
          const paint = !configured || Math.abs(span - gripLength) > .3;
          for (let ring = 0; ring <= along; ring++) {
            // Extra rings at the wrist keep the cuff round and the stitches narrow.
            const t = Math.pow(ring / along,1.8);
            const distance = t * span;
            curve.getPoint(t,center);
            tangent.set(0,0,0);
            curve.getTangent(t,tangent);
            across.crossVectors(tangent,up).normalize();
            top.crossVectors(across,tangent).normalize();
            const cloth = Math.min(1,distance / 2.4);
            const widen = cloth * cloth * (3 - 2*cloth);
            const base = shade(distance);
            for (let j = 0; j <= around; j++) {
              const angle = j / around * Math.PI * 2;
              const pleat = Math.min(1, distance * 3);
              const fold = pleat * (.023 * Math.sin(distance*7.7 + 2.2 * Math.sin(angle)) +
                .013 * Math.cos(distance*15 - angle*3)) * Math.exp(-distance * .12);
              point.copy(center)
                .addScaledVector(top,(.315 + .27*widen + fold) * Math.cos(angle))
                .addScaledVector(across,(.443 + .25*widen + fold) * Math.sin(angle));
              const index = ring * (around + 1) + j;
              positions[index*3] = point.x;
              positions[index*3 + 1] = point.y;
              positions[index*3 + 2] = point.z;
              if (paint) {
                const grain = .90 + .06*Math.sin(angle*5 + distance*12) + .04*Math.sin(angle*13 - distance*29);
                colors[index*3] = base.r * grain;
                colors[index*3 + 1] = base.g * grain;
                colors[index*3 + 2] = base.b * grain;
                uv[index*2] = t;
                uv[index*2 + 1] = j/around;
              }
            }
          }
          geometry.attributes.position.needsUpdate = true;
          if (paint) {
            geometry.attributes.uv.needsUpdate = true;
            geometry.attributes.color.needsUpdate = true;
            gripLength = span;
            configured = true;
          }
          geometry.computeVertexNormals();
        }
      };
    }

    const tableFocus = {x: 0,z: 0, zoom: 1};
    const targetFocus = {...tableFocus};
    let needsRender = true;
    function frame() {
      for (const key of ["x","z","zoom"]) {
        if (Math.abs(tableFocus[key]-targetFocus[key])>.001) {
          tableFocus[key]+=(targetFocus[key]-tableFocus[key])*.085;
          needsRender=true;
        }
      }
      if (needsRender) {
        camera.position.set(tableFocus.x+.15,9.3,7.8+tableFocus.z);
        camera.lookAt(tableFocus.x,0,tableFocus.z);
        camera.zoom=tableFocus.zoom;
        camera.updateProjectionMatrix();
        renderer.render(scene,camera);
        needsRender=false;
      }
      requestAnimationFrame(frame);
    }
    function fit() {
      const {clientWidth:width,clientHeight:height}=container;
      if (!width || !height) return;
      const aspect=width/height;
      const halfWidth=Math.max(6.88,aspect*3.83);
      camera.left=-halfWidth; camera.right=halfWidth;
      camera.top=halfWidth/aspect; camera.bottom=-camera.top;
      renderer.setSize(width,height,false);
      needsRender=true;
    }
    const observer=new ResizeObserver(fit);
    observer.observe(container);
    fit();
    requestAnimationFrame(frame);

    function animate(duration, update) {
      return new Promise(resolve=>{
        let start;
        function tick(time){
          start??=time;
          const part=Math.min((time-start)/duration,1);
          update(part);
          needsRender=true;
          if(part<1) requestAnimationFrame(tick);
          else resolve();
        }
        requestAnimationFrame(tick);
      });
    }
    function chooseFocus(x,z,zoom) {
      targetFocus.x = reducedMotion ? 0 : x;
      targetFocus.z = reducedMotion ? 0 : z;
      targetFocus.zoom = reducedMotion ? 1 : zoom;
    }
    const release = new T.Vector3(3.05,.94,1.92);
    const reachStart = new T.Vector3(8.7,1.62,2.38);
    const carry = [
      new T.Vector3(-.96,.55,.13), new T.Vector3(-1.43,.56,-.39),
      new T.Vector3(-1.85,.58,.29), new T.Vector3(-1.39,.93,.05)
    ];
    const carryingPoint = new T.Vector3();
    const carryingRotation = new T.Quaternion();
    const farSide = () => tableFocus.x + camera.right / camera.zoom + 4.4;
    const yUp = new T.Vector3(0,1,0);
    const localUp = new T.Vector3();
    function shortPose(index) {
      localUp.fromArray(art.bone.topNormals,index*3).normalize();
      return new T.Quaternion().setFromUnitVectors(localUp,yUp);
    }
    const floorPoint = new T.Vector3();
    function restOnRug(piece) {
      let lowest = Infinity;
      const hull = art.bone.hull;
      for (let i = 0; i < hull.length; i += 3) {
        floorPoint.fromArray(hull, i).applyQuaternion(piece.quaternion);
        lowest = Math.min(lowest, floorPoint.y * piece.scale.y);
      }
      piece.position.y = .006 - lowest;
    }
    const trail = new T.InstancedMesh(bone, ivory, 10);
    trail.castShadow = true;
    trail.receiveShadow = true;
    const marker = new T.Object3D();
    for (let step = 1; step <= trail.count; step++) {
      marker.position.set(positionFor(step), 0, (laneZ[0] + laneZ[1]) / 2);
      marker.scale.setScalar(.60 + .034 * Math.sin(step * 2.8));
      marker.quaternion.copy(shortPose(0));
      marker.rotateOnWorldAxis(yUp, .05 * Math.sin(step * 2.1));
      restOnRug(marker);
      marker.updateMatrix();
      trail.setMatrixAt(step - 1, marker.matrix);
    }
    trail.instanceMatrix.needsUpdate = true;
    scene.add(trail);
    function displayRest() {
      dice.forEach(({piece,disk},index)=>{
        piece.position.set(-2.16+1.43*index,.37,1.97+Math.sin(index*3.4)*.12);
        piece.quaternion.copy(shortPose(index));
        piece.rotateOnWorldAxis(yUp,[.24,-.35,.20,.53][index]);
        restOnRug(piece);
        disk.visible=false;
      });
    }
    displayRest();

    const aimOrigin = new T.Vector3();
    const aimTarget = new T.Vector3();
    return {
      aimLine({angle, power}) {
        const distance = 1.1 + 4.2 * power;
        const targetZ = Math.max(physics.AimZMin, Math.min(physics.AimZMax, release.z + Math.sin(angle) * distance));
        aimOrigin.set(release.x, .04, release.z).project(camera);
        aimTarget.set(release.x - Math.cos(angle) * distance, .04, targetZ).project(camera);
        const halfWidth = container.clientWidth / 2;
        const halfHeight = container.clientHeight / 2;
        return [
          (1 + aimOrigin.x) * halfWidth, (1 - aimOrigin.y) * halfHeight,
          (1 + aimTarget.x) * halfWidth, (1 - aimTarget.y) * halfHeight
        ];
      },
      reset() {
        horses.forEach(({token,animal,legs},player)=>{
          token.position.set(horseStart,.032,laneZ[player]);
          animal.position.y=animal.rotation.z=0;
          for(const leg of legs) leg.rotation.z=0;
        });
        displayRest();
        handGroup.visible=false;
        sleeve.show(false);
        chooseFocus(0,0,1);
        needsRender=true;
      },
      async roll(onImpact, onEdge, player = 0, aim = null) {
        const toss=physics.createToss(C,art.bone,Math.random,onImpact,onEdge,aim);
        const releaseYaw = .025 + (aim?.angle ?? 0) * .55;
        const releasePitch = -.13;
        const releaseAngle = new T.Quaternion().setFromEuler(new T.Euler(-.08,releaseYaw,releasePitch));
        const gripRotation = releaseAngle.clone().invert();
        const held = toss.bodies.map((body, index) => ({
          position: new T.Vector3(body.position.x,body.position.y,body.position.z).sub(release).applyQuaternion(gripRotation),
          rotation: gripRotation.clone().multiply(new T.Quaternion(body.quaternion.x,body.quaternion.y,body.quaternion.z,body.quaternion.w)),
          resting: new T.Quaternion().setFromAxisAngle(yUp, [.8, -.54, -.37, 1.31][index]).multiply(shortPose([0,2,1,3][index]))
        }));
        dice.forEach(({disk})=>{disk.visible=false;});
        sleeve.select(player);
        reachStart.x = Math.max(8.7,farSide());
        chooseFocus(1.1,1.46,1.18);
        const swing = aim ? 320 - aim.power * 115 : reducedMotion ? 255 : 690;
        await animate(swing,part=>{
          const eased=part*part*(3-2*part);
          const relax=Math.max(0,(part-.64)/.36);
          const opening=relax*relax*(3-2*relax);
          handGroup.position.lerpVectors(reachStart,release,eased);
          handGroup.position.y+=Math.sin(Math.PI*part)*.23;
          handGroup.position.z+=Math.sin(Math.PI*part)*.12;
          handGroup.rotation.set(.18*(1-opening)-.08*opening,.09*(1-eased)+releaseYaw*eased,
            .04*(1-opening)+releasePitch*opening);
          hand.morphTargetInfluences[0] = .94 * (1-opening);
          sleeve.follow(handGroup,farSide()+2);
          dice.forEach(({piece},i)=>{
            carryingPoint.lerpVectors(carry[i], held[i].position, opening);
            carryingRotation.slerpQuaternions(held[i].resting, held[i].rotation, opening);
            piece.position.copy(carryingPoint).applyQuaternion(handGroup.quaternion).add(handGroup.position);
            piece.quaternion.copy(handGroup.quaternion).multiply(carryingRotation);
          });
          handGroup.visible=true;
          sleeve.show(true);
        });

        await new Promise(resolve=>{
          let last;
          let remainder=0;
          let elapsed=0;
          let focusTransition=false;
          function tick(now){
            last??=now;
            const elapsedFrame=Math.min((now-last)/1000,.22);
            last=now;
            elapsed+=elapsedFrame;
            remainder+=elapsedFrame;
            let done=false;
            while(remainder>=physics.FixedStep && !done) {
              done=toss.step();
              remainder-=physics.FixedStep;
            }
            if (elapsed < .46) {
              const slide=elapsed/.46;
              const retreat=slide*slide*(3-2*slide);
              const flick=Math.sin(Math.PI*Math.min(elapsed/.13,1))*.18;
              handGroup.position.x=release.x+retreat*(reachStart.x-release.x)-flick;
              handGroup.position.y=release.y+Math.sin(Math.PI*slide)*.18+slide*.24;
              handGroup.position.z=release.z+slide*.28;
              handGroup.rotation.set(-.08+.34*slide,releaseYaw-.10*slide,releasePitch+.32*slide);
              hand.morphTargetInfluences[0]=.23*retreat;
              sleeve.follow(handGroup,farSide()+2);
            } else {
              handGroup.visible=false;
              sleeve.show(false);
            }
            if (elapsed > .5 && !focusTransition) {
              focusTransition=true;
              chooseFocus(-.52,1.73,1.23);
            }
            dice.forEach(({piece},i)=>{
              const body=toss.bodies[i];
              piece.position.set(body.position.x,body.position.y+.003,body.position.z);
              piece.quaternion.set(body.quaternion.x,body.quaternion.y,body.quaternion.z,body.quaternion.w);
            });
            needsRender=true;
            if(done) resolve();
            else requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        });
        const faces=toss.faces();
        const meanX=toss.bodies.reduce((sum,b)=>sum+b.position.x,0)/4;
        chooseFocus(Math.max(-2.2,Math.min(2.2,meanX)),1.54,1.25);
        dice.forEach(({piece,disk},i)=>{
          disk.position.set(piece.position.x,.019,piece.position.z);
        });
        needsRender=true;
        return faces;
      },
      highlight(faces, bonus) {
        dice.forEach(({disk},i)=>{disk.visible=bonus || faces[i]===0;});
        needsRender=true;
      },
      async move(player,before,after) {
        chooseFocus(0,0,1);
        const steps=after-before;
        if(!steps) return;
        const {token,animal,legs}=horses[player];
        await animate(stepDuration*steps+85,part=>{
          const stride=Math.sin(Math.PI*2*part*steps);
          token.position.x=positionFor(before+steps*part);
          animal.position.y=Math.abs(Math.sin(Math.PI*part*steps))*.17;
          animal.rotation.z=stride*.1;
          legs.forEach((leg,i)=>{
            leg.rotation.z=stride*(i===0||i===3?.28:-.24);
          });
        });
        for(const leg of legs) leg.rotation.z=0;
      }
    };
  }

  function makeBoneViewer(container) {
    const T=window.THREE;
    if (!T) return null;
    let renderer;
    try { renderer=new T.WebGLRenderer({antialias:true,alpha:true}); } catch (error) { return null; }
    const scene=new T.Scene();
    const camera=new T.PerspectiveCamera(29,1,.1,15);
    camera.position.set(1.45,1.53,2.05);
    camera.lookAt(0,0,0);
    const object=new T.Mesh(artGeometry(T,window.KazhykArt.bone),boneMaterial(T));
    scene.add(object,new T.HemisphereLight(0xffe9cf,0xa38a78,2.35));
    const key=new T.DirectionalLight(0xffe2b9,3.8);
    key.position.set(-2,3,2);
    const fill=new T.DirectionalLight(0xd3e0ee,1.3);
    fill.position.set(1,1,-2);
    scene.add(key,fill);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.03;
    renderer.domElement.setAttribute("aria-hidden","true");
    container.append(renderer.domElement);
    const up=new T.Vector3(0,1,0);
    let drag;
    function draw() {
      const w=container.clientWidth;
      const h=container.clientHeight;
      if(!w||!h) return;
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      renderer.setSize(w,h,false);
      renderer.render(scene,camera);
    }
    container.addEventListener("pointerdown",e=>{drag={x:e.clientX,y:e.clientY};container.setPointerCapture(e.pointerId);});
    container.addEventListener("pointerup",()=>{drag=undefined;});
    container.addEventListener("pointercancel",()=>{drag=undefined;});
    container.addEventListener("pointermove",e=>{
      if(!drag) return;
      object.rotateOnWorldAxis(up,(e.clientX-drag.x)*.012);
      object.rotateOnWorldAxis(new T.Vector3(1,0,0),(e.clientY-drag.y)*.012);
      drag={x:e.clientX,y:e.clientY};
      draw();
    });
    return (side)=>{
      const localUp=new T.Vector3().fromArray(window.KazhykArt.bone.topNormals,side*3).normalize();
      object.quaternion.setFromUnitVectors(localUp,up);
      object.rotateOnWorldAxis(up, .38);
      draw();
    };
  }

  window.createKazhykBoard=makeBoard;
  window.createKazhykBoneViewer=makeBoneViewer;
})();
