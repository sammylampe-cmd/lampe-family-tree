# Lampe family tree

Static copy of the family tree, published at https://sammylampe-cmd.github.io/lampe-family-tree/.

The site is built from `data/tree.json`. Living adults show family photos even when they have no bio. Photos of minors stay hidden. Living birth dates and places stay hidden. Anyone with a bio, living or deceased, shows that text as a Story. Pages send `noindex, nofollow`, and `robots.txt` disallows every path.

```bash
npm ci
npm run build
```

The production files are written to `out/` and expect to be served from `/lampe-family-tree/`.
