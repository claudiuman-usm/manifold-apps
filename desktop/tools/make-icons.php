<?php

/**
 * Draws the app's two icons with GD, the same way the hub draws its touch
 * icons — so there is no binary blob to keep in git. Run: npm run icons
 *
 *   src/assets/trayTemplate.png (+@2x) — the menu-bar note. A macOS template
 *   image: black shapes and alpha only, which the system tints for light and
 *   dark menu bars.
 *
 *   build/icon.png — the 1024px app icon, the hub's amber diagonal gradient
 *   with a white note. electron-builder turns it into the .icns.
 */

const SS = 8; // drawn this many times too big, then shrunk — cheap antialiasing

/** An eighth note: head, stem, flag. Coordinates are fractions of the canvas. */
function note($img, int $size, array $colour): void
{
    $c = imagecolorallocatealpha($img, $colour[0], $colour[1], $colour[2], 0);
    $u = fn (float $f): int => (int) round($f * $size);

    imagefilledellipse($img, $u(0.40), $u(0.70), $u(0.40), $u(0.30), $c);
    imagefilledrectangle($img, $u(0.565), $u(0.17), $u(0.645), $u(0.71), $c);
    imagefilledpolygon($img, [
        $u(0.645), $u(0.17),
        $u(0.86), $u(0.30),
        $u(0.86), $u(0.47),
        $u(0.645), $u(0.34),
    ], $c);
}

function canvas(int $size)
{
    $img = imagecreatetruecolor($size, $size);
    imagealphablending($img, false);
    imagesavealpha($img, true);
    imagefilledrectangle($img, 0, 0, $size, $size, imagecolorallocatealpha($img, 0, 0, 0, 127));
    imagealphablending($img, true);

    return $img;
}

function shrink($big, int $bigSize, int $size)
{
    $out = canvas($size);
    imagealphablending($out, false);
    imagecopyresampled($out, $big, 0, 0, 0, 0, $size, $size, $bigSize, $bigSize);
    imagesavealpha($out, true);

    return $out;
}

function save($img, string $path): void
{
    @mkdir(dirname($path), 0775, true);
    imagepng($img, $path);
    imagedestroy($img);
    echo 'wrote ', $path, PHP_EOL;
}

// ---- menu-bar icon: black note on nothing, at 16 and 32 points.
foreach ([16 => 'trayTemplate.png', 32 => 'trayTemplate@2x.png'] as $size => $name) {
    $big = canvas($size * SS);
    note($big, $size * SS, [0, 0, 0]);
    save(shrink($big, $size * SS, $size), __DIR__.'/../src/assets/'.$name);
}

// ---- app icon: My Music's own pink gradient (the same three stops as the
// module's favicon in resources/views/partials/favicon.blade.php), white note.
$size = 1024;
$icon = canvas($size);
imagealphablending($icon, true);
$from = [249, 168, 212];  // #f9a8d4
$mid = [236, 72, 153];    // #ec4899
$to = [192, 132, 252];    // #c084fc
$lerp = fn (array $a, array $b, float $t): array => [
    (int) round($a[0] + ($b[0] - $a[0]) * $t),
    (int) round($a[1] + ($b[1] - $a[1]) * $t),
    (int) round($a[2] + ($b[2] - $a[2]) * $t),
];
$span = 2 * ($size - 1);
for ($y = 0; $y < $size; $y++) {
    for ($x = 0; $x < $size; $x++) {
        $t = ($x + $y) / $span;
        [$r, $g, $b] = $t < 0.5 ? $lerp($from, $mid, $t / 0.5) : $lerp($mid, $to, ($t - 0.5) / 0.5);
        imagesetpixel($icon, $x, $y, ($r << 16) | ($g << 8) | $b);
    }
}

// The glyph is drawn big, then dropped in at 72% so the icon keeps the margin
// every other app icon on the Dock has.
$inset = (int) round($size * 0.14);
$glyph = canvas($size * 2);
note($glyph, $size * 2, [255, 255, 255]);
$flat = shrink($glyph, $size * 2, $size - 2 * $inset);
imagealphablending($icon, true);
imagecopy($icon, $flat, $inset, $inset, 0, 0, $size - 2 * $inset, $size - 2 * $inset);
imagedestroy($flat);
save($icon, __DIR__.'/../build/icon.png');
