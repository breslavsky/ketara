// A film plays while it is on screen and stops when it leaves; one card's films start together.
const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const films = e.target.querySelectorAll("video.play");
    for (const v of films) {
      if (e.isIntersecting) { v.preload = "auto"; v.currentTime = 0; v.play().catch(() => {}); } else v.pause();
    }
  }
}, { threshold: 0.35 });
document.querySelectorAll(".frames, .shot").forEach((el) => seen.observe(el));
