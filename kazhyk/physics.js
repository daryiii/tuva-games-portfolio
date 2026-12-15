"use strict";

(function (root) {
  const FixedStep = 1 / 100;
  const MaxTime = 4.7;
  const Scale = .93;
  const DieCount = 4;
  const AimZMin = 1.10;
  const AimZMax = 2.98;
  const Landings = [
    {x: 2.22, z: 1.49}, {x: 1.68, z: 2.21}, {x: 1.14, z: 1.55}, {x: .82, z: 2.25}
  ];

  function initialPose(i) {
    return {x: Landings[i].x, y: 1.42 + i * .12, z: Landings[i].z};
  }

  function aimFromDrag(x, y, fullPower) {
    if (x > -8) return null;
    const angle = Math.atan2(y * .8, Math.max(-x, fullPower * .22));
    return {
      angle: Math.max(-.36, Math.min(.36, angle)),
      power: Math.min(1, Math.hypot(x, y) / fullPower)
    };
  }

  function buildHull(C, model) {
    const points = [];
    const faces = [];
    for (let i = 0; i < model.hull.length; i += 3) {
      points.push(new C.Vec3(model.hull[i] * Scale, model.hull[i + 1] * Scale, model.hull[i + 2] * Scale));
    }
    for (let i = 0; i < model.hullTriangles.length; i += 3) {
      faces.push(model.hullTriangles.slice(i, i + 3));
    }
    return new C.ConvexPolyhedron(points, faces);
  }

  function pickFace(body, model, C) {
    const top = body.quaternion.conjugate().vmult(new C.Vec3(0, 1, 0));
    let choice = 0;
    let best = -Infinity;
    let nextBest = -Infinity;
    for (let i = 0; i < model.topNormals.length; i += 3) {
      const match = top.x * model.topNormals[i] + top.y * model.topNormals[i + 1] + top.z * model.topNormals[i + 2];
      if (match > best) {
        nextBest = best;
        best = match;
        choice = i / 3;
      } else {
        nextBest = Math.max(nextBest, match);
      }
    }
    return best >= .75 && best - nextBest >= .09 ? choice : -1;
  }

  function createToss(C, model, random = Math.random, onImpact = () => {}, onEdge = () => {}, aim = null) {
    const world = new C.World();
    world.gravity.set(0, -27, 0);
    world.allowSleep = true;
    world.broadphase = new C.SAPBroadphase(world);
    world.solver.iterations = 8;
    world.defaultContactMaterial.friction = .5;
    world.defaultContactMaterial.restitution = .24;

    const boneMaterial = new C.Material("bone");
    const feltMaterial = new C.Material("felt");
    world.addContactMaterial(new C.ContactMaterial(boneMaterial, feltMaterial, {
      friction: .59, restitution: .26, contactEquationStiffness: 6e6, contactEquationRelaxation: 4
    }));
    world.addContactMaterial(new C.ContactMaterial(boneMaterial, boneMaterial, {
      friction: .41, restitution: .28
    }));

    const floor = new C.Body({mass: 0, material: feltMaterial});
    floor.addShape(new C.Plane());
    floor.quaternion.setFromAxisAngle(new C.Vec3(1, 0, 0), -Math.PI / 2);
    world.addBody(floor);

    // The cushions also contain airborne collisions during stronger guided throws.
    const cushionHeight = aim ? 1.95 : .80;
    for (const [x, z, width, depth] of [[-5.73, 2.05, .09, 1.4], [5.73, 2.05, .09, 1.4],
      [0, 3.46, 5.8, .10], [0, .66, 5.8, .10]]) {
      const side = new C.Body({mass: 0, material: feltMaterial, position: new C.Vec3(x, cushionHeight - .12, z)});
      side.addShape(new C.Box(new C.Vec3(width, cushionHeight, depth)));
      world.addBody(side);
    }

    const shape = buildHull(C, model);
    const bodies = Array.from({length: DieCount}, (_, i) => {
      const body = new C.Body({mass: .12 + i * .004, material: boneMaterial,
        linearDamping: .24, angularDamping: .29,
        allowSleep: true, sleepSpeedLimit: .17, sleepTimeLimit: .32});
      body.addShape(shape);
      const initial = initialPose(i);
      body.position.set(initial.x, initial.y, initial.z);
      const elevation = random();
      const around = random() * Math.PI * 2;
      const twist = random() * Math.PI * 2;
      const lower = Math.sqrt(1 - elevation);
      const upper = Math.sqrt(elevation);
      body.quaternion.set(lower * Math.sin(around), lower * Math.cos(around),
        upper * Math.sin(twist), upper * Math.cos(twist));
      body.velocity.set(-3.3 - random() * 2.5, 1.9 + random() * 2.6, (random() - .45) * 2.8);
      body.angularVelocity.set((random() - .5) * 28, (random() - .5) * 20, (random() - .5) * 26);
      if (aim) {
        const {x, y, z} = body.velocity;
        const pace = .56 + .90 * aim.power;
        const cos = Math.cos(aim.angle);
        const sin = Math.sin(aim.angle);
        const lateral = z * .56;
        const lift = y * (.76 + .48 * aim.power);
        const airTime = (lift + Math.sqrt(lift * lift + 54 * initial.y)) / 27;
        const across = pace * (-x * sin + lateral * cos);
        // Keep the intended first landing in the throw area even at full strength.
        const lo = (AimZMin - initial.z) / airTime;
        const hi = (AimZMax - initial.z) / airTime;
        body.velocity.set(
          pace * (x * cos + lateral * sin),
          lift,
          Math.max(lo, Math.min(hi, across))
        );
        body.angularVelocity.scale(.72 + .62 * aim.power, body.angularVelocity);
      }
      body.addEventListener("collide", event => {
        if (event.contact && event.body === floor) onImpact(Math.abs(event.contact.getImpactVelocityAlongNormal()));
      });
      world.addBody(body);
      return body;
    });

    let ticks = 0;
    let stillTicks = 0;
    let extra = 0;
    function rollOffEdge(body) {
      body.wakeUp();
      body.velocity.set((random()-.5)*1.8-body.position.x*.1,4.6+random()*1.25, (2-body.position.z)*.55+(random()-.5)*.8);
      body.angularVelocity.set((random()-.5)*34,(random()-.5)*22,(random()-.5)*31);
    }
    return {
      bodies,
      step() {
        world.step(FixedStep);
        ticks++;
        if (ticks > 80 && bodies.every(body => body.sleepState === C.Body.SLEEPING ||
          (body.velocity.norm2() < .008 && body.angularVelocity.norm2() < .016))) {
          stillTicks++;
        } else {
          stillTicks = 0;
        }
        if (stillTicks < 15 && ticks * FixedStep < MaxTime) return false;
        const tipped = bodies.filter(body => pickFace(body,model,C) < 0);
        if (!tipped.length || extra >= 2) return true;
        onEdge(tipped.length);
        tipped.forEach(rollOffEdge);
        extra++;
        ticks = 0;
        stillTicks = 0;
        return false;
      },
      faces() {
        return bodies.map(body => pickFace(body, model, C));
      }
    };
  }

  const api = {Scale, FixedStep, AimZMin, AimZMax, initialPose, aimFromDrag, createToss};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KazhykPhysics = api;
})(typeof window === "undefined" ? globalThis : window);
