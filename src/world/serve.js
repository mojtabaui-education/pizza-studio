// What stands beside the finished pizza: the box with its name and stamp, and the cutter.
import { ease } from '../clock.js';
import { clamp, createTrack, lerp, seg } from './track.js';

const BOX = { x: 1.12, z: 3.0, turn: -0.08 };
const CUTTER = { x: -1.35, z: 2.75, turn: 0.5 };

export function createServe(models, stage, { reduced, thump }) {
  const { box, cutter } = models;
  const inOut = createTrack({ reduced }), press = createTrack({ reduced });
  const now = { box: 0, cutter: 0, stamp: 0, squash: 0, jump: 0 };
  let wanted = false, stamped = false;
  stage.main.add(box.object, cutter);

  function draw() {
    const place = (o, seat, k, side) => {
      o.visible = k > 0.001;
      if (!o.visible) return;
      const far = 1 - k;
      o.position.set(seat.x + side * far * 4, Math.max(0, Math.sin(clamp(k) * Math.PI)) * 0.7 + now.jump * (o === cutter ? 1.5 : 1), seat.z + far * 1.5);
      o.rotation.y = seat.turn + side * far * 0.7;
      const s = clamp(k * 4);
      o.scale.setScalar(s);
    };
    place(box.object, BOX, now.box, 1);
    place(cutter, CUTTER, now.cutter, -1);
    if (box.object.visible) {
      box.object.scale.y *= 1 - now.squash;
      box.object.scale.x *= 1 + now.squash * 0.4;
      box.object.scale.z *= 1 + now.squash * 0.4;
      box.setStamp(now.stamp);
    }
    // the blurred tomatoes would sit right behind the cutter
    const show = now.cutter < 0.5;
    if (stage.props.tomatoes.visible !== show) { stage.props.tomatoes.visible = show; stage.refreshPropShadows(); }
    stage.invalidate();
  }
  const settle = (t, at) => { const u = t - at; return u > 0 ? 0.1 * Math.exp(-u * 9) * Math.cos(u * 26) : 0; };

  const api = {
    now,
    set(on) {
      if (on === wanted) return inOut.promise;
      wanted = on;
      if (!on) { press.drop(); stamped = false; now.jump = 0; }
      const from = { ...now };
      const dur = on ? 1.25 : 0.4;
      return inOut.run(dur, (t) => {
        now.box = lerp(from.box, on ? 1 : 0, on ? seg(t, 0.15, 0.75, ease.out) : seg(t, 0, 0.35));
        now.cutter = lerp(from.cutter, on ? 1 : 0, on ? seg(t, 0.4, 0.95, ease.out) : seg(t, 0.05, 0.4));
        // the box arrives open and claps shut
        if (on) box.setOpen(from.box > 0.5 ? 0 : 0.55 * (1 - seg(t, 0.55, 0.85, ease.in)));
        now.squash = on && t < dur ? settle(t, 0.85) : 0;
        if (!on && t >= dur) now.stamp = 0;
        draw();
      });
    },
    setName(text) { box.setName(text); stage.invalidate(); },
    stamp() {
      if (stamped) return press.promise;
      stamped = true;
      let hit = false;
      return press.run(0.75, (t) => {
        now.stamp = seg(t, 0, 0.26, ease.in);
        now.squash = t < 0.75 ? settle(t, 0.26) * 2 : 0;
        const u = clamp((t - 0.3) / 0.26); // the blow throws box and cutter up a little
        now.jump = 0.6 * u * (1 - u);
        if (t >= 0.26 && !hit) { hit = true; if (t < 0.75) thump(); }
        draw();
      });
    },
    finish() { inOut.finish(); press.finish(); },
    get busy() { return inOut.busy || press.busy; },
    get out() { return wanted; },
    get stamped() { return stamped; },
  };
  box.setOpen(0);
  draw();
  return api;
}
