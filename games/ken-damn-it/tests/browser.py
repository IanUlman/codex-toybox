"""Run with Playwright for Python and a Chromium binary. No game test hooks."""
import os
import shutil
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[3]


class Pages(SimpleHTTPRequestHandler):
    """Serve a project subpath, including requests for directory indexes."""

    def translate_path(self, path):
        if not path.startswith("/codex-toybox/"):
            return str(ROOT / "missing-route")
        return super().translate_path(path.removeprefix("/codex-toybox"))

    def log_message(self, *args):
        pass


def capture(page, name):
    if folder := os.getenv("KEN_SCREENSHOTS"):
        page.screenshot(path=Path(folder) / f"{name}.png")


def text(page, selector):
    return page.locator(selector).inner_text()


def check_layout(page):
    assert page.evaluate("""() => {
      const buttons = Array.from(document.querySelectorAll('button,a')).filter(b => b.offsetWidth)
      return buttons.every((b,i) => {
        const r = b.getBoundingClientRect()
        return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight &&
          buttons.slice(i+1).every(other => {
            const o = other.getBoundingClientRect()
            return r.right<=o.left || o.right<=r.left || r.bottom<=o.top || o.bottom<=r.top
          })
      }) && document.documentElement.scrollWidth===innerWidth && window.scrollY===0
    }"""), page.viewport_size


def desktop(browser, base, errors):
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: print(msg.text) if msg.type == "error" and "favicon.ico" not in msg.location.get("url","") else None)
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
    page.goto(base)
    for slug in ("tap-rush", "claire-tactics", "ken-damn-it"):
        link = page.locator(f'a.game[href="./games/{slug}/"]')
        link.wait_for()
        assert link.count() == 1
        assert page.request.get(base+"games/"+slug+"/").ok
    page.locator('a[href="./games/ken-damn-it/"]').click()
    page.wait_for_url(base+"games/ken-damn-it/")
    page.wait_for_timeout(350)
    assert text(page, "#message") == ""
    assert text(page, "#time") == "0:00"
    check_layout(page)
    capture(page, "desktop")
    for key in "qwe":
        page.keyboard.down(key)
    assert page.locator(".pressed").count() == 3
    page.keyboard.up("w")
    assert page.locator(".pressed").count() == 2
    page.evaluate("window.dispatchEvent(new Event('blur'))")
    assert page.locator(".pressed").count() == 0
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    for key in "qe":
        page.keyboard.up(key)
    page.keyboard.press("r")
    assert text(page, "#attempt") == "2"
    assert text(page, "#time") == "0:00"
    page.locator("#info").click()
    assert page.locator("dialog").is_visible()
    page.keyboard.press("Escape")
    page.locator("#sound").click()
    assert page.locator("#sound").get_attribute("aria-pressed") == "false"
    # Drive browser key events and paints on a synthetic timeline. Move only
    # the frame clock; no access to the simulation, scoring or ball state.
    page.add_init_script("""window.requestAnimationFrame = fn => { window.paintFrame = fn }""")
    page.reload()
    assert page.locator("#sound").get_attribute("aria-pressed") == "false"
    page.evaluate("window.paintFrame(0)")
    page.evaluate("""() => {
      window.key = (key, time, down) => {
        const event = new KeyboardEvent(down ? 'keydown' : 'keyup', {key})
        Object.defineProperty(event, 'timeStamp', {value: 1000+time*1000/240})
        window.dispatchEvent(event)
      }
      window.paint = tick => window.paintFrame(1000+tick*1000/240)
      key('q',0,true)
      key('d',8,true)
      key('d',40,false)
      key('w',56,true)
      key('q',96,false)
      key('w',112,false)
      paint(140)
    }""")
    capture(page, "flight")
    page.evaluate("for (let t=160;t<=960;t+=40) window.paint(t)")
    assert text(page, "#time") == "0:04"
    assert text(page, "#catches") == "0"
    assert 2 < float(text(page, "#hold")) < 3
    capture(page, "balance")
    page.evaluate("window.paint(1000)")
    assert text(page, "#catches") == "1"
    assert "mastered" in text(page, "#message")
    capture(page, "success")
    page.evaluate("""() => {
      key('w',1000,true)
      for (let t=1040;t<=1200;t+=40) window.paint(t)
      key('w',1200,false)
    }""")
    assert text(page, "#hold") == "0.00"
    assert float(text(page, "#best").split()[0]) >= 3
    page.keyboard.press("r")
    page.reload()
    assert text(page, "#catches") == "1"
    assert float(text(page, "#best").split()[0]) >= 3
    assert text(page, "#attempt") == "1"
    page.locator('a.utility').click()
    assert page.url == base
    page.close()
    print("PASS desktop, keyboard, pause, replay, score, spill, persistence and launcher")


def mobile(browser, base, errors):
    page = browser.new_page(viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: print(msg.text) if msg.type == "error" and "favicon.ico" not in msg.location.get("url","") else None)
    cdp = page.context.new_cdp_session(page)
    cdp.send("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5})
    page.goto(base+"games/ken-damn-it/")
    page.wait_for_timeout(250)
    buttons = page.locator("[data-key]")
    assert buttons.count() == 6
    assert page.evaluate("navigator.maxTouchPoints") == 5
    assert not text(page, "#message")
    points = {}
    for i, key in enumerate("qwe"):
        b = page.locator(f'[data-key="{key}"]').bounding_box()
        points[key] = dict(x=b["x"]+b["width"]/2, y=b["y"]+b["height"]/2, id=i+1)

    def touch(kind, active):
        cdp.send("Input.dispatchTouchEvent", {
            "type": "touch"+kind, "touchPoints": [points[k] for k in active]
        })
        page.wait_for_timeout(60)

    def pressed():
        return page.locator(".pressed").evaluate_all("els => els.map(b=>b.dataset.key).join('')")

    touch("Start", "qwe")
    assert pressed() == "qwe", pressed()
    touch("End", "w")
    assert pressed() == "qe", pressed()
    touch("Cancel", "")
    assert pressed() == ""
    page.locator("#restart").tap()
    assert text(page, "#attempt") == "2"
    assert text(page, "#time") == "0:00"
    assert page.evaluate("window.visualViewport.scale") == 1
    # Interrupt a reset with a finger held down and then release the old pointer.
    touch("Start", "q")
    assert pressed() == "q"
    page.locator("#restart").evaluate("button=>button.click()")
    assert pressed() == ""
    touch("End", "q")
    assert text(page, "#attempt") == "3"
    assert text(page, "#time") == "0:00"
    for w, h in [(844,390),(667,375),(568,320),(390,844),(320,568),(768,1024),(1024,768)]:
        page.set_viewport_size(dict(width=w, height=h))
        page.wait_for_timeout(200)
        check_layout(page)
        assert buttons.evaluate_all("els=>els.every(b=>b.offsetWidth>=48 && b.offsetHeight>=48)")
        capture(page, f"touch-{w}")
    page.close()
    print("PASS simultaneous touch, independent release, cancellation, reset and 7 touch layouts")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Pages, directory=ROOT)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/codex-toybox/"
        errors = []
        with sync_playwright() as pw:
            with pw.chromium.launch(executable_path=shutil.which("chromium")) as browser:
                desktop(browser, base, errors)
                mobile(browser, base, errors)
        server.shutdown()
        assert not errors, errors
