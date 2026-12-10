(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const route = document.body.dataset.paRoute;
  function hasDraft(form) {
    return Boolean(form && (form.querySelector("#pa-work-assignment")?.value
      || form.querySelector("#pa-work-description")?.value.trim()
      || form.querySelector("#pa-work-photos")?.files.length
      || form.querySelector('input[type="checkbox"]:checked')));
  }
  if (!route) {
    const workFrame = $("pa-work-frame");
    const paFrames = [["#pa-online", $("pa-online-frame")], ["#pa-work-report", workFrame]]
      .filter(([, frame]) => frame);
    const readWork = () => {
      try {
        const doc = workFrame?.hasAttribute("src") ? workFrame.contentDocument : null;
        return doc?.body?.dataset.paRoute === "pa-work-report" ? doc : null;
      } catch (_) { return null; }
    };
    const signalWork = type => {
      if (!readWork()) return;
      const win = workFrame.contentWindow;
      win.dispatchEvent(new win.Event(type));
    };
    window.HubPaEntry = Object.freeze({
      hasDraft: () => hasDraft(readWork()?.getElementById("pa-work-form")),
      reset: () => {
        if (readWork()) signalWork("mu:pa-host-reset");
        workFrame?.removeAttribute("src");
      }
    });
    for (const [hash, frame] of paFrames) {
      let shellObserver, resizeFrame = () => {};
      frame.addEventListener("load", () => {
        shellObserver?.disconnect();
        resizeFrame = () => {};
        const shell = frame.contentDocument?.querySelector("body.pa-embedded .pa-report-shell");
        if (!shell) return;
        resizeFrame = () => {
          const height = Math.ceil(shell.getBoundingClientRect().height);
          if (!Number.isFinite(height) || height < 1) return;
          const target = Math.max(420, height + 24) + "px";
          if (frame.style.height !== target) frame.style.height = target;
        };
        resizeFrame();
        if (typeof ResizeObserver === "function") {
          shellObserver = new ResizeObserver(resizeFrame);
          shellObserver.observe(shell);
        }
      });
      window.addEventListener("resize", () => resizeFrame());
      const sync = () => {
        if (location.hash === hash && !frame.hasAttribute("src")) frame.src = frame.dataset.src;
        resizeFrame();
      };
      window.addEventListener("hashchange", sync);
      sync();
    }
    window.addEventListener("hashchange", () => signalWork("mu:pa-host-route"));
    window.addEventListener("mu:profile-changed", () => signalWork("mu:profile-changed"));
    return;
  }
  if (route === "pa-online" && location.hash === "#pa-work-report") {
    location.replace("./#pa-work-report");
    return;
  }
  if (location.hash !== "#" + route) history.replaceState(history.state, "", "#" + route);
  const framed = window.parent !== window;
  const embed = framed && new URLSearchParams(location.search).get("embed") === "1";
  const active = $(route === "pa-online" ? "pa-online-view" : "pa-work-view");
  active.hidden = false;
  const form = $("pa-work-form");
  if (form) form.addEventListener("submit", ev => ev.preventDefault());
  if (route === "pa-work-report" && framed) {
    // Same-origin app shell owns the only profile selector for the embedded form.
    // The profile is a display name, never authorization for a server action.
    let owner;
    try {
      const frame = window.parent.document.getElementById("pa-work-frame");
      if (embed && frame?.contentWindow === window) owner = window.parent;
    } catch (_) {}
    window.HubPaWorkRouteActive = () => Boolean(owner && owner.location.hash === "#pa-work-report");
    if (!owner) {
      $("pa-work-status").textContent = "กรุณาเปิดรายงานจากหน้าแบบฟอร์มของแอป";
      return;
    }
    document.body.classList.add("pa-embedded");
    window.HubSelectedProfile = Object.freeze({ get: () => owner.HubSelectedProfile?.get() || null });
    return;
  }
  if (embed) document.body.classList.add("pa-embedded");
  const profile = window.HubProfileController.create({
    hasWork: () => hasDraft(form),
    resetWork: () => form?.reset(),
    onChange: () => window.dispatchEvent(new CustomEvent("mu:profile-changed"))
  });
  if (route === "pa-work-report" && !profile.getName()) profile.open();
})();
