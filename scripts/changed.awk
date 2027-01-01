# Maps changed files to test areas for `just changed`.
# A package's own files run its area and the areas of the packages that import it.
/^apps\/web\//        { a["web"]; next }
/^apps\/server\//     { a["server"]; next }
/^packages\/ui\//     { a["ui"]; a["web"]; next }
/^packages\/shared\// { a["shared"]; a["web"]; a["server"]; next }
/\.md$/               { next }
                      { all = 1 }
END {
  # Anything else, such as package.json or the justfile, needs every test.
  if (all) exit 1
  for (k in a) print k
}
