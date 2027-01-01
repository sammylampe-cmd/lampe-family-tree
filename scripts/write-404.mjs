import { writeFileSync } from "node:fs";

const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="robots" content="noindex, nofollow" />
    <meta http-equiv="refresh" content="0; url=/lampe-family-tree/" />
    <title>Family Tree</title>
    <script>
      location.replace("/lampe-family-tree/" + location.hash);
    </script>
  </head>
  <body>
    <p><a href="/lampe-family-tree/">Open the family tree</a></p>
  </body>
</html>
`;

writeFileSync("out/404.html", html);
