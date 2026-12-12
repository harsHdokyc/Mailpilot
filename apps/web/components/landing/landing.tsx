"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { Draggable } from "gsap/Draggable";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import "./landing.css";

if (typeof window !== "undefined") gsap.registerPlugin(ScrollTrigger, Draggable);

const PLANE = "M2.5 11.2 21.5 2.5 15.2 21.5 11.4 13.6z";
const Plane = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={PLANE} /></svg>
);
const Tick = () => (
  <svg className="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg>
);

const CHECKLIST = [
  ["Nothing sends without your hold", "Sending is a deliberate gesture. Let go early and the whole batch stays put."],
  ["A daily limit that holds", "Your cap and your send window are enforced on the server, not just in the UI."],
  ["A bad list stops itself", "Once 20 emails are out and more than 5% bounce, the campaign pauses on its own."],
  ["Opt-outs are final", "Anyone who asks to stop goes on the block list and is never emailed again."],
  ["Every email is checked first", "Missing names, bare domains and stray addresses are caught before anything is queued."],
  ["Capped on purpose", "500 recipients a campaign and 3 redrafts a day keep every send considered."],
] as const;

const TRIPS = [
  ["09:31", "PRIYA NAIR", "DEPARTED"],
  ["09:35", "DAN KESSLER", "REPLIED"],
  ["09:39", "MEI LIN", "DEPARTED"],
  ["09:43", "TOMAS RUIZ", "BOARDING"],
  ["09:47", "ANA BELL", "QUEUED"],
  ["09:51", "SAM OKAFOR", "QUEUED"],
] as const;

export function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const q = <T extends HTMLElement = HTMLElement>(s: string) => el.querySelector<T>(s)!;
    const qa = <T extends HTMLElement = HTMLElement>(s: string) => Array.from(el.querySelectorAll<T>(s));
    const R = gsap.utils.random;
    const mm = gsap.matchMedia();

    mm.add({ motion: "(prefers-reduced-motion: no-preference)", reduce: "(prefers-reduced-motion: reduce)" }, (ctx) => {
      const pre = q(".pre");
      if ((ctx.conditions as { reduce: boolean }).reduce) {
        pre.style.display = "none"; // static page: nothing animates, nothing is hidden
        const plain = q("#hold2");
        const toLogin = () => router.push("/login");
        plain.addEventListener("click", toLogin); // no hold gesture without motion: a plain click goes straight there
        return () => plain.removeEventListener("click", toLogin);
      }

      const prevRestore = history.scrollRestoration;
      history.scrollRestoration = "manual";
      window.scrollTo(0, 0);

      // ---- smooth scroll, driven by the GSAP ticker so ScrollTrigger stays in sync
      const lenis = new Lenis({ lerp: 0.09 });
      lenis.stop();
      lenis.on("scroll", ScrollTrigger.update);
      const raf = (t: number) => lenis.raf(t * 1000);
      gsap.ticker.add(raf);
      gsap.ticker.lagSmoothing(0);

      // ---- split the headline into characters (once) for the cursor field
      const h1 = q(".hero h1");
      if (!h1.querySelector(".ch")) {
        const walk = (n: Node) => {
          Array.from(n.childNodes).forEach((c) => {
            if (c.nodeType === 3) {
              const f = document.createDocumentFragment();
              Array.from(c.textContent ?? "").forEach((ch) => {
                const s = document.createElement("span");
                s.className = "ch";
                s.textContent = ch === " " ? " " : ch;
                f.append(s);
              });
              c.replaceWith(f);
            } else walk(c);
          });
        };
        qa(".hero h1 .ln > span").forEach(walk);
      }
      const heroChars = qa(".hero h1 .ch");

      // ---- preloader -> curtain -> hero reveal (short after the first visit this session)
      const seen = sessionStorage.getItem("lp-seen") === "1";
      const count = q(".pre .count");
      const bar = q(".pre .line i");
      const pl = q(".pre svg");
      const st = { n: 0 };
      const objs = qa(".obj");
      gsap.set(".hero h1 .ln > span", { yPercent: 110 });
      gsap.set([".hero .lede", ".hero .cta", ".coords", "#board"], { autoAlpha: 0, y: 20 });
      gsap.set(objs, { autoAlpha: 0, y: -140, rotation: () => R(-35, 35) });
      gsap.timeline({ defaults: { ease: "power3.out" } })
        .to(st, {
          n: 100, duration: seen ? 0.5 : 2.2, ease: "power2.inOut",
          onUpdate: () => {
            count.textContent = String(Math.round(st.n));
            bar.style.width = `${st.n}%`;
            pl.style.transform = `translateX(${(window.innerWidth * 0.92 - 28) * st.n / 100}px)`;
          },
        })
        .to(pre, { yPercent: -100, duration: 1, ease: "expo.inOut" }, "+=.15")
        .to(".hero h1 .ln > span", { yPercent: 0, duration: 1.2, stagger: 0.1, ease: "expo.out" }, "-=.45")
        .to([".coords", "#board", ".hero .lede", ".hero .cta"], { autoAlpha: 1, y: 0, duration: 0.9, stagger: 0.08 }, "-=.8")
        .to(objs, { autoAlpha: 1, y: 0, rotation: (_i: number, t: HTMLElement) => parseFloat(t.dataset.r ?? "0"), duration: 1.3, stagger: 0.14, ease: "back.out(1.5)" }, "-=1.1")
        .add(() => { lenis.start(); pre.style.display = "none"; sessionStorage.setItem("lp-seen", "1"); });

      // ---- paper-plane cursor with a fading dashed flight path
      const cur = q(".plane-cur");
      const cvs = q<HTMLCanvasElement>(".trail");
      const c2d = cvs.getContext("2d")!;
      const fit = () => {
        const d = window.devicePixelRatio || 1;
        cvs.width = window.innerWidth * d;
        cvs.height = window.innerHeight * d;
        c2d.setTransform(d, 0, 0, d, 0, 0);
      };
      fit();
      window.addEventListener("resize", fit);
      const pts: { x: number; y: number }[] = [];
      let px = -99, py = -99, ang = 0;
      const drawTrail = () => {
        c2d.clearRect(0, 0, window.innerWidth, window.innerHeight);
        if (pts.length > 1) {
          c2d.setLineDash([2, 7]); c2d.lineWidth = 2; c2d.lineCap = "round";
          for (let i = 1; i < pts.length; i++) {
            c2d.strokeStyle = `rgba(232,68,30,${(i / pts.length) * 0.85})`;
            c2d.beginPath(); c2d.moveTo(pts[i - 1].x, pts[i - 1].y); c2d.lineTo(pts[i].x, pts[i].y); c2d.stroke();
          }
        }
        if (pts.length) pts.shift(); // the trail decays when the mouse rests
      };
      gsap.ticker.add(drawTrail);

      // ---- one mousemove handler: cursor, desk parallax, headline field, footer wordmark field
      const objIns = qa(".obj .in");
      const fw = q("#fw");
      if (!fw.querySelector(".ch")) fw.innerHTML = Array.from(fw.textContent ?? "").map((c) => `<span class="ch">${c}</span>`).join("");
      const fch = Array.from(fw.querySelectorAll<HTMLElement>(".ch"));
      const onMove = (e: MouseEvent) => {
        const dx = e.clientX - px, dy = e.clientY - py;
        if (Math.hypot(dx, dy) > 3) ang = (Math.atan2(dy, dx) * 180) / Math.PI + 42; // the glyph points up-right at rest
        px = e.clientX; py = e.clientY;
        gsap.set(cur, { x: px, y: py, rotation: ang });
        pts.push({ x: px, y: py });
        if (pts.length > 34) pts.shift();
        const sy = window.scrollY, vh = window.innerHeight;
        if (sy < vh * 1.2) {
          const nx = (px / window.innerWidth) * 2 - 1, ny = (py / vh) * 2 - 1;
          objIns.forEach((o) => {
            const d = parseFloat((o.parentElement as HTMLElement).dataset.d ?? "0");
            gsap.to(o, { x: -nx * d, y: -ny * d, duration: 0.9, ease: "power3.out", overwrite: "auto" });
          });
          heroChars.forEach((c) => {
            const r = c.getBoundingClientRect();
            const k = Math.max(0, 1 - Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2)) / 220);
            c.style.transform = `translateY(${-k * 0.12}em) skewX(${-k * 10}deg)`;
            if (!c.closest("em")) c.style.color = k > 0.55 ? "var(--signal)" : "";
          });
        }
        fch.forEach((c) => {
          const r = c.getBoundingClientRect();
          if (r.top > vh || r.bottom < 0) return;
          const k = Math.max(0, 1 - Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2)) / 340);
          c.style.transform = `translateY(${-k * 9}%) rotate(${(px - (r.left + r.width / 2)) * k * 0.025}deg)`;
          c.style.color = k > 0.5 ? "#FDFCF8" : "";
        });
      };
      window.addEventListener("mousemove", onMove);

      // ---- magnetic CTA
      const cta = q(".hero .cta");
      const cx = gsap.quickTo(cta, "x", { duration: 0.4, ease: "power3" });
      const cy = gsap.quickTo(cta, "y", { duration: 0.4, ease: "power3" });
      const onCta = (e: MouseEvent) => {
        const r = cta.getBoundingClientRect();
        cx((e.clientX - r.left - r.width / 2) * 0.3);
        cy((e.clientY - r.top - r.height / 2) * 0.4);
      };
      const offCta = () => { cx(0); cy(0); };
      cta.addEventListener("mousemove", onCta);
      cta.addEventListener("mouseleave", offCta);

      // ---- runway marquee: drifts, speeds up and skews with scroll velocity
      const track = q(".runway .track");
      let mx = 0, vel = 0;
      lenis.on("scroll", (e: { velocity: number }) => { vel = e.velocity; });
      const drift = () => {
        mx -= 1.1 + Math.abs(vel) * 0.9;
        const half = track.scrollWidth / 2;
        if (mx < -half) mx += half;
        gsap.set(track, { x: mx, skewX: gsap.utils.clamp(-12, 12, -vel * 0.8) });
      };
      gsap.ticker.add(drift);

      gsap.to(h1, { yPercent: -12, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } });

      // ---- split-flap departure board
      const GL = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:· ";
      const WID = [5, 13, 8];
      const board = q("#board");
      board.innerHTML = '<div class="hd eyebrow"><span>Departures</span><span>Gate 04</span></div>';
      const rows = [0, 1, 2].map(() => {
        const r = document.createElement("div");
        r.className = "r";
        const cols = WID.map((n, k) => {
          const g = document.createElement("div");
          g.className = "g" + (k === 2 ? " st" : "");
          const cs = Array.from({ length: n }, () => {
            const c = document.createElement("div");
            c.className = "c"; c.textContent = " "; g.append(c);
            return c;
          });
          r.append(g);
          return { g, cs };
        });
        board.append(r);
        return cols;
      });
      const flap = (cell: HTMLElement, ch: string, delay: number) => {
        let n = Math.floor(R(4, 9));
        const tick = () => {
          if (n-- <= 0) { cell.textContent = ch; return; }
          cell.textContent = GL[Math.floor(Math.random() * GL.length)];
          gsap.fromTo(cell, { rotationX: -70 }, { rotationX: 0, duration: 0.07 });
          gsap.delayedCall(0.055, tick);
        };
        gsap.delayedCall(delay / 1000, tick);
      };
      let off = 0;
      const showTrips = () => {
        rows.forEach((cells, ri) => {
          const t = TRIPS[(off + ri) % TRIPS.length];
          cells.forEach((col, k) => {
            const s = t[k].padEnd(WID[k], " ");
            col.cs.forEach((c, i) => flap(c, s[i], ri * 220 + k * 90 + i * 28));
            if (k === 2) col.g.classList.toggle("ok", t[2] === "DEPARTED" || t[2] === "REPLIED");
          });
        });
        off = (off + 1) % TRIPS.length;
      };
      gsap.delayedCall(4.2, () => { showTrips(); gsap.delayedCall(5.2, showTrips).repeat(-1); });

      // ---- the desk: pick things up, throw them, they settle back
      Draggable.create(objs, {
        bounds: ".hero", type: "x,y",
        onPress(this: Draggable) { gsap.to(this.target, { scale: 1.06, zIndex: 20, duration: 0.25 }); },
        onDrag(this: Draggable) {
          const t = this.target as HTMLElement;
          gsap.to(t, { rotation: gsap.utils.clamp(-18, 18, this.deltaX * 1.4) + parseFloat(t.dataset.r ?? "0"), duration: 0.3, overwrite: "auto" });
        },
        onRelease(this: Draggable) {
          const t = this.target as HTMLElement;
          gsap.to(t, { scale: 1, rotation: parseFloat(t.dataset.r ?? "0"), duration: 0.8, ease: "elastic.out(1,.5)" });
        },
      });

      // ---- manifesto: every word lights up as you scroll (chips count as words)
      const mf = q("#mfText");
      if (!mf.querySelector(".w")) {
        Array.from(mf.childNodes).forEach((n) => {
          if (n.nodeType === 3) {
            const f = document.createDocumentFragment();
            (n.textContent ?? "").split(/(\s+)/).forEach((t) => {
              if (!t.trim()) { f.append(" "); return; }
              const s = document.createElement("span");
              s.className = "w"; s.textContent = t; f.append(s);
            });
            n.replaceWith(f);
          } else if (n.nodeType === 1) (n as HTMLElement).classList.add("w");
        });
      }
      gsap.fromTo("#mfText .w", { opacity: 0.12 }, { opacity: 1, stagger: 0.12, ease: "none", scrollTrigger: { trigger: "#mf", start: "top 65%", end: "bottom 75%", scrub: true } });

      // ---- floating ephemera: drift at their own speed, can be picked up
      qa(".fl").forEach((f) => {
        const sp = parseFloat(f.dataset.speed ?? "0.3");
        gsap.set(f, { rotation: parseFloat(f.dataset.r ?? "0") });
        gsap.fromTo(f, { y: sp * 260 }, { y: -sp * 260, ease: "none", scrollTrigger: { trigger: f.parentElement, start: "top bottom", end: "bottom top", scrub: true } });
      });
      Draggable.create(qa(".fl .in"), {
        type: "x,y",
        onPress(this: Draggable) { gsap.to(this.target, { scale: 1.08, duration: 0.2 }); },
        onRelease(this: Draggable) { gsap.to(this.target, { scale: 1, x: 0, y: 0, duration: 1.1, ease: "elastic.out(1,.45)" }); },
      });

      // ---- flight plan: pinned, scrubbed four-step story
      const steps = qa(".plan .step"), panels = qa(".plan .panel"), labels = qa("[data-r-label]");
      gsap.set(steps.slice(1), { autoAlpha: 0, yPercent: 12 });
      gsap.set(panels.slice(1), { autoAlpha: 0, y: 24 });
      const stepNo = q("#stepno");
      const ring = q("#hold circle");
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: "#plan", start: "top top", end: "+=320%", pin: true, scrub: 0.6,
          onUpdate: (s) => {
            const i = Math.min(3, Math.floor(s.progress * 4));
            labels.forEach((l, j) => l.classList.toggle("on", j === i));
            stepNo.textContent = `0${i + 1}`;
          },
        },
      });
      tl.to(".rail .bar i", { scaleX: 1, ease: "none", duration: 4 }, 0)
        .to(".rail .bar svg", { left: "calc(100% - 22px)", ease: "none", duration: 4 }, 0);
      for (let i = 1; i < 4; i++) {
        tl.to(steps[i - 1], { autoAlpha: 0, yPercent: -12, duration: 0.35 }, i - 0.2)
          .to(panels[i - 1], { autoAlpha: 0, y: -24, duration: 0.35 }, i - 0.2)
          .to(steps[i], { autoAlpha: 1, yPercent: 0, duration: 0.45 }, i)
          .to(panels[i], { autoAlpha: 1, y: 0, duration: 0.45 }, i);
      }

      // the small demo hold in the Hold step: press, hold, release
      const demo = q("#hold");
      const demoLab = demo.querySelector("b")!;
      let demoTween: gsap.core.Tween | undefined;
      const demoDown = () => {
        demoTween = gsap.to(ring, { strokeDashoffset: 0, duration: 1.4, ease: "none", overwrite: true, onComplete: () => { demoLab.textContent = "Sent"; } });
      };
      const demoUp = () => {
        if (demoTween && demoTween.progress() < 1) { gsap.to(ring, { strokeDashoffset: 534, duration: 0.4, overwrite: true }); demoLab.textContent = "Hold"; }
      };
      demo.addEventListener("pointerdown", demoDown);
      demo.addEventListener("pointerup", demoUp);
      demo.addEventListener("pointerleave", demoUp);

      // ---- checklist: six notes start scattered and settle into the grid; each gets ticked
      const settle = [-1.2, 0.8, -0.6, 1, -0.8, 0.6];
      qa(".card").forEach((c, i) => {
        gsap.set(c, { x: R(-1, 1) * window.innerWidth * 0.3, y: R(-0.1, 0.8) * window.innerHeight * 0.7, rotation: R(-26, 26) });
        gsap.to(c, { x: 0, y: 0, rotation: settle[i], ease: "none", scrollTrigger: { trigger: ".cards", start: "top 90%", end: "top 22%", scrub: 0.8 } });
        gsap.fromTo(c.querySelector(".tick path"), { strokeDashoffset: 30 }, { strokeDashoffset: 0, duration: 0.5, delay: i * 0.13, ease: "power2.out", scrollTrigger: { trigger: ".cards", start: "top 28%", toggleActions: "play none none reverse" } });
      });
      Draggable.create(qa(".card article"), {
        type: "x,y",
        onPress(this: Draggable) { gsap.to(this.target, { scale: 1.05, duration: 0.2 }); },
        onRelease(this: Draggable) { gsap.to(this.target, { scale: 1, x: 0, y: 0, duration: 1, ease: "elastic.out(1,.5)" }); },
      });

      // ---- numbers count up once
      qa(".nums b").forEach((b) => {
        const to = Number(b.dataset.to), o = { v: 0 };
        ScrollTrigger.create({
          trigger: b, start: "top 88%", once: true,
          onEnter: () => gsap.to(o, { v: to, duration: to > 100 ? 2.2 : 1.2, ease: "power3.out", onUpdate: () => { b.textContent = Math.round(o.v) + (b.dataset.suf ?? ""); } }),
        });
      });

      // ---- finale: hold to board. One plane rides the runway as you hold; let go early and it taxis back.
      const go = q("#hold2");
      const fill = q("#hold2 .fill");
      const lab = q("#hold2 b");
      const jet = q(".jetp");
      const trace = q(".trace");
      const glow = q(".finale .glow");
      const run = q(".rwy-line");
      const rl = q(".rwy-line .rl");
      const lines = qa("#finale h2 .ln > span");
      gsap.set(lines, { yPercent: 110 });
      gsap.set([".finale .gate", ".finale .cta-row", ".finale .sub"], { autoAlpha: 0, y: 16 });
      gsap.set(rl, { scaleX: 0 });
      gsap.timeline({ scrollTrigger: { trigger: "#finale", start: "top 60%", once: true } })
        .to(".finale .gate", { autoAlpha: 1, y: 0, duration: 0.8 })
        .to(lines, { yPercent: 0, duration: 1.2, stagger: 0.12, ease: "expo.out" }, "<0.1")
        .to(rl, { scaleX: 1, duration: 1.4, ease: "power3.inOut" }, "-=0.8")
        .to([".finale .cta-row", ".finale .sub"], { autoAlpha: 1, y: 0, duration: 0.8, stagger: 0.1 }, "-=0.6");
      gsap.to(glow, { scale: 1.08, duration: 5, ease: "sine.inOut", repeat: -1, yoyo: true });

      const prog = { v: 0 };
      let launched = false;
      let holdTween: gsap.core.Tween | undefined;
      const travel = () => run.clientWidth - jet.offsetWidth;
      const render = () => {
        fill.style.transform = `scaleX(${prog.v})`;
        trace.style.transform = `scaleX(${prog.v})`;
        gsap.set(jet, { x: prog.v * travel() });
        glow.style.opacity = String(0.35 + prog.v * 0.55);
      };
      render();
      const takeoff = () => {
        launched = true;
        lab.textContent = "Cleared for takeoff";
        gsap.timeline()
          .to(jet, { x: travel() + 160, y: -120, rotation: -16, opacity: 0, duration: 1.1, ease: "power2.in" })
          .add(() => router.push("/login"), "-=0.35");
      };
      const goDown = () => {
        if (launched) return;
        holdTween = gsap.to(prog, { v: 1, duration: 1.6, ease: "none", onUpdate: render, onComplete: takeoff });
      };
      const goUp = () => {
        if (!launched && holdTween && holdTween.progress() < 1) gsap.to(prog, { v: 0, duration: 0.7, ease: "power3.out", overwrite: true, onUpdate: render });
      };
      const goKeyDown = (e: KeyboardEvent) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); goDown(); } };
      const goKeyUp = (e: KeyboardEvent) => { if (e.key === " " || e.key === "Enter") goUp(); };
      go.addEventListener("pointerdown", goDown);
      go.addEventListener("pointerup", goUp);
      go.addEventListener("pointerleave", goUp);
      go.addEventListener("keydown", goKeyDown);
      go.addEventListener("keyup", goKeyUp);

      // ---- curtain footer: wordmark rises letter by letter; a jet crosses the runway; clock; anchors
      const rise = gsap.fromTo(fch, { yPercent: 80, opacity: 0 }, { yPercent: 0, opacity: 1, stagger: 0.05, duration: 1.2, ease: "expo.out", paused: true });
      ScrollTrigger.create({ trigger: ".wrap", start: "bottom 92%", onEnter: () => rise.play(), onLeaveBack: () => rise.reverse() });
      gsap.fromTo(".foot .jet", { left: "0%" }, { left: "98%", duration: 7, ease: "none", repeat: -1 });
      const clock = q("#clock");
      const paintClock = () => { clock.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };
      paintClock();
      const clockTimer = window.setInterval(paintClock, 15000);
      const toTop = () => lenis.scrollTo(0, { duration: 2.2 });
      q("#totop").addEventListener("click", toTop);
      const anchors = qa<HTMLAnchorElement>("a[data-anchor]");
      const onAnchor = (e: Event) => {
        e.preventDefault();
        lenis.scrollTo((e.currentTarget as HTMLElement).dataset.anchor!, { duration: 2 });
      };
      anchors.forEach((a) => a.addEventListener("click", onAnchor));

      ScrollTrigger.refresh();

      return () => {
        window.clearInterval(clockTimer);
        window.removeEventListener("resize", fit);
        window.removeEventListener("mousemove", onMove);
        cta.removeEventListener("mousemove", onCta);
        cta.removeEventListener("mouseleave", offCta);
        demo.removeEventListener("pointerdown", demoDown);
        demo.removeEventListener("pointerup", demoUp);
        demo.removeEventListener("pointerleave", demoUp);
        go.removeEventListener("pointerdown", goDown);
        go.removeEventListener("pointerup", goUp);
        go.removeEventListener("pointerleave", goUp);
        go.removeEventListener("keydown", goKeyDown);
        go.removeEventListener("keyup", goKeyUp);
        q("#totop").removeEventListener("click", toTop);
        anchors.forEach((a) => a.removeEventListener("click", onAnchor));
        gsap.ticker.remove(raf);
        gsap.ticker.remove(drawTrail);
        gsap.ticker.remove(drift);
        lenis.destroy();
        history.scrollRestoration = prevRestore;
      };
    }, el);

    return () => mm.revert();
  }, [router]);

  return (
    <div className="lp" ref={root}>
      <noscript><style>{".lp .pre{display:none!important}"}</style></noscript>

      <div className="pre" id="pre" aria-hidden="true">
        <div className="tag eyebrow"><b>MailPilot</b> · pre-flight check</div>
        <div className="line"><i /></div>
        <Plane />
        <div className="count">0</div>
      </div>

      <canvas className="trail" id="trail" aria-hidden="true" />
      <svg className="plane-cur" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={PLANE} /></svg>

      <div className="wrap">
        <header className="hero">
          <div className="coords eyebrow"><span>RWY 04 · CLEARED</span><span>0 emails sent without you</span></div>
          <div className="main">
            <div>
              <h1 aria-label="Cold email, cleared for takeoff.">
                <span className="ln"><span>Cold email,</span></span>
                <span className="ln"><span>cleared for</span></span>
                <span className="ln"><span><em>takeoff.</em></span></span>
              </h1>
              <div className="board" id="board" aria-hidden="true" />
            </div>
            <div className="desk" id="desk" aria-hidden="true">
              <div className="obj" data-d="14" data-r="-6" style={{ left: "2%", top: "14%" }}>
                <div className="in pass">
                  <div className="l">
                    <div className="rt">BOARDING PASS · COLD EMAIL</div>
                    <div className="nm">Priya Nair</div>
                    <div className="rt">YOU → LINEAR</div>
                    <div className="kv"><div><small>GATE</small><b>04</b></div><div><small>SEAT</small><b>1A</b></div><div><small>DEPARTS</small><b>09:31</b></div></div>
                  </div>
                  <div className="s"><div className="bar" /></div>
                </div>
              </div>
              <div className="obj" data-d="26" data-r="5" style={{ right: 0, top: "42%" }}>
                <div className="in env"><div className="p"><small>TO</small><i>Dan Kessler</i><i>Axiom Labs, SF</i></div></div>
              </div>
              <div className="obj" data-d="38" data-r="-9" style={{ left: "8%", bottom: "2%" }}>
                <div className="in stamp"><div className="f"><Plane /><small>AIR MAIL</small></div></div>
              </div>
              <div className="obj" data-d="20" data-r="0" style={{ left: "30%", bottom: 0 }}>
                <div className="in mark">
                  <svg viewBox="0 0 132 132">
                    <defs><path id="cc" d="M66 66m-50 0a50 50 0 1 1 100 0a50 50 0 1 1-100 0" /></defs>
                    <circle cx="66" cy="66" r="62" fill="none" stroke="currentColor" strokeWidth="1.5" />
                    <g className="spin"><text><textPath href="#cc">HOLD TO SEND · NOTHING LEAVES WITHOUT YOU · </textPath></text></g>
                    <text className="mid" x="66" y="74" textAnchor="middle">sent</text>
                  </svg>
                </div>
              </div>
            </div>
          </div>
          <div className="row">
            <p className="lede"><b>Brief it in plain words.</b> MailPilot drafts every email, schedules the gaps, and sends nothing until you hold the button.</p>
            <Link className="cta" href="/login"><span>Start flying</span><Plane /></Link>
          </div>
        </header>

        <div className="runway" aria-hidden="true">
          <div className="track">
            {[0, 1].map((k) => ["Brief", "Draft", "Personalise", "Hold to send", "Track replies"].map((w) => <span key={`${k}-${w}`}>{w}</span>))}
          </div>
        </div>

        <section className="manifesto" id="mf">
          <div className="fl" data-speed=".5" data-r="12" style={{ right: "7%", top: "8%" }} aria-hidden="true">
            <div className="in stamp"><div className="f"><Plane /><small>AIR MAIL</small></div></div>
          </div>
          <div className="fl" data-speed=".3" data-r="-8" style={{ right: "1%", bottom: "-16%" }} aria-hidden="true">
            <div className="in env"><div className="p"><small>TO</small><i>Mei Lin</i><i>Plume, London</i></div></div>
          </div>
          <p className="mf" id="mfText">
            Most cold email is spray and pray <span className="chip a"><Plane />SENT</span>. MailPilot is a pilot. It checks the list, writes for every person, spaces each send, then waits <span className="chip b"><i />HOLD</span> for your hand.
          </p>
        </section>

        <section className="plan" id="plan">
          <div className="left">
            <div className="step"><div className="no">01 / Brief</div><h2>Tell it who, <em>in a sentence.</em></h2><p>No forms. Describe the people and the pitch; the agent asks only what it&apos;s missing.</p></div>
            <div className="step"><div className="no">02 / Draft</div><h2>One template, <em>every name.</em></h2><p>Placeholders fill from your list. Variants are assigned and the rules checked before anything is queued.</p></div>
            <div className="step"><div className="no">03 / Hold</div><h2>Nothing leaves <em>without you.</em></h2><p>Sending is a deliberate gesture: press and hold. Release early and nothing goes.</p></div>
            <div className="step"><div className="no">04 / Track</div><h2>Watch it <em>land.</em></h2><p>Sent, replied, bounced. A plain ledger, not a dashboard of vanity metrics.</p></div>
          </div>
          <div className="sheet" aria-hidden="true">
            <div className="top eyebrow"><span>Flight log · sample</span><span id="stepno">01</span></div>
            <div className="panel">
              <div className="bub me">Founders of seed-stage dev tools, about 40 people. Pitch: a 15-minute audit of their onboarding.</div>
              <div className="bub ai">Got it. One question: should replies go to you or to a teammate?</div>
              <div className="bub me">Me.</div>
            </div>
            <div className="panel">
              <div className="eyebrow">Subject</div>
              <div className="mail">Quick idea for <span className="ph">{"{{company}}"}</span>&apos;s onboarding</div>
              <div className="eyebrow" style={{ marginTop: 10 }}>Body</div>
              <div className="mail">Hi <span className="ph">{"{{first_name}}"}</span>,<br />I tried <span className="ph">{"{{company}}"}</span>&apos;s signup flow and noticed three places new users stall. Happy to walk you through them in 15 minutes.<br /><br />— Harsh</div>
            </div>
            <div className="panel">
              <div className="holdwrap">
                <div className="hold" id="hold"><svg className="rg" viewBox="0 0 172 172"><circle cx="86" cy="86" r="85" /></svg><b>Hold</b></div>
                <div className="eyebrow">40 emails · 4 min apart · 9:30 start</div>
              </div>
            </div>
            <div className="panel">
              <div className="led"><i className="g" /><span>Priya N. · Linear</span><small>sent 09:31</small></div>
              <div className="led"><i className="g r" /><span>Dan K. · Axiom</span><small>replied</small></div>
              <div className="led"><i className="g" /><span>Mei L. · Plume</span><small>sent 09:39</small></div>
              <div className="led"><i className="g q" /><span>Tomás R. · Hexa</span><small>queued 09:43</small></div>
              <div className="led"><i className="g q" /><span>Ana B. · Stack</span><small>queued 09:47</small></div>
            </div>
          </div>
          <div className="rail" aria-hidden="true">
            <span className="eyebrow" data-r-label>Brief</span>
            <div className="bar"><i /><svg viewBox="0 0 24 24" fill="currentColor"><path d={PLANE} /></svg></div>
            <span className="eyebrow" data-r-label>Draft</span><span className="eyebrow" data-r-label>Hold</span><span className="eyebrow" data-r-label>Track</span>
          </div>
        </section>

        <section className="check" id="checklist">
          <div className="eyebrow">Pre-flight checklist</div>
          <h2>Cold email is chaos. <em>This is the order.</em></h2>
          <div className="cards">
            {CHECKLIST.map(([title, body], i) => (
              <div className="card" key={title}>
                <article><i className="tape" /><Tick /><small>{String(i + 1).padStart(2, "0")}</small><h3>{title}</h3><p>{body}</p></article>
              </div>
            ))}
          </div>
        </section>

        <section className="nums">
          <div className="n"><b data-to="5" data-suf="%">5%</b><small>bounce rate that pauses a campaign</small></div>
          <div className="n"><b data-to="500">500</b><small>recipients per campaign, by design</small></div>
          <div className="n"><b data-to="1">1</b><small>gesture to send: press and hold</small></div>
          <div className="n"><b data-to="0">0</b><small>emails sent without you</small></div>
        </section>

        <section className="finale" id="finale">
          <div className="glow" aria-hidden="true" />
          <div className="gate eyebrow"><span>Last call</span><span className="live"><i />Gate 04 · now boarding</span></div>
          <h2 aria-label="Ready when you are.">
            <span className="ln"><span>Ready when</span></span>
            <span className="ln"><span><em>you are.</em></span></span>
          </h2>
          <div className="rwy-line" aria-hidden="true"><i className="rl" /><i className="trace" /><span className="jetp"><Plane /></span></div>
          <div className="cta-row">
            <button type="button" className="boarding" id="hold2" aria-label="Press and hold to take off and sign in">
              <span className="fill" aria-hidden="true" /><b>Hold to take off</b><small>1.6 s</small>
            </button>
            <Link className="skip" href="/login">or just sign in</Link>
          </div>
          <p className="eyebrow sub">Connect Gmail · brief it · hold to send</p>
        </section>
      </div>

      <footer className="foot">
        <div className="top">
          <div><div className="eyebrow">MailPilot</div><p className="tag">Cold email, cleared for takeoff.</p></div>
          <div className="cols">
            <div><h4>Start</h4><Link href="/login">Sign in</Link><Link href="/login">Get started</Link></div>
            <div><h4>Read</h4><a href="#plan" data-anchor="#plan">How it flies</a><a href="#checklist" data-anchor="#checklist">The checklist</a></div>
          </div>
        </div>
        <div className="mid eyebrow">
          <svg className="jet" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={PLANE} /></svg>
          <span>Local <b id="clock">--:--</b></span>
          <span>RWY 04 · all systems cleared</span>
          <button type="button" id="totop">Back to top ↑</button>
        </div>
        <div className="fw" id="fw" aria-hidden="true">MailPilot</div>
      </footer>
    </div>
  );
}
