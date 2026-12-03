# Legacy test entrypoint; the single-screen blackjack scenario is now tested in v001.18.
from pathlib import Path
source = Path(__file__).with_name('test_blackjack_v118_browser.py').read_text()
exec(compile(source, str(Path(__file__).with_name('test_blackjack_v118_browser.py')), 'exec'))
