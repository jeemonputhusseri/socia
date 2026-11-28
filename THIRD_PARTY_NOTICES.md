# Third-party notices

## instagram-agent (Jake Schincariol)

Parts of Socia are ported or adapted from the instagram-agent plugin,
https://github.com/Jakeschincariol/instagram-agent-skill :

- `src/slop.ts`: the "AI-sounding" word, phrase and pattern list from `skills/ig-human/slop.json`
  ("journey" removed; the "hashtag wall" pattern is not used).
- `src/hooks.ts`: the hook check, adapted from `skills/ig-reel/hookscore.py`, and four hook
  formulas from `skills/ig-reel/hooks.json` (Nobody Tells You, Permission, Contrarian Flip,
  The Superlative) with new examples written for this page.
- `src/cards.ts`: the on-screen card timing check, inspired by `skills/ig-reel/beats.py`.

```
MIT License

Copyright (c) 2026 Jake Schincariol

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
