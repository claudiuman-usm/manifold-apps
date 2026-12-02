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

// ---- app icon: the hub's own mark for My Music, exactly as the website
// draws its favicon (resources/views/partials/favicon.blade.php): a rounded
// square filled with the module's three pink stops, nothing on top.
// Proportions from that SVG: inset 3/32, corner radius 8/26, stops at 0/.55/1.
const STOPS = [[249, 168, 212], [236, 72, 153], [192, 132, 252]];
const INSET = 3 / 32;
const RADIUS = 8 / 26;

$lerp = fn (array $a, array $b, float $t): array => [
    (int) round($a[0] + ($b[0] - $a[0]) * $t),
    (int) round($a[1] + ($b[1] - $a[1]) * $t),
    (int) round($a[2] + ($b[2] - $a[2]) * $t),
];

/** The gradient runs corner to corner across the square, as in the SVG. */
$stopAt = function (float $t) use ($lerp): array {
    return $t < 0.55
        ? $lerp(STOPS[0], STOPS[1], $t / 0.55)
        : $lerp(STOPS[1], STOPS[2], ($t - 0.55) / 0.45);
};

$size = 1024;
$big = $size * 2; // drawn double, then shrunk, so the corners come out smooth
$img = canvas($big);
imagealphablending($img, false);

$inset = $big * INSET;
$side = $big - 2 * $inset;
$r = $side * RADIUS;
$lo = $inset + $r;
$hi = $inset + $side - $r;

for ($y = 0; $y < $big; $y++) {
    for ($x = 0; $x < $big; $x++) {
        // Inside the rounded square? The corners are quarter circles.
        $cx = min(max($x + 0.5, $lo), $hi);
        $cy = min(max($y + 0.5, $lo), $hi);
        if (($x + 0.5 - $cx) ** 2 + ($y + 0.5 - $cy) ** 2 > $r * $r) {
            continue;
        }
        $t = (($x - $inset) + ($y - $inset)) / (2 * $side);
        [$cr, $cg, $cb] = $stopAt(max(0.0, min(1.0, $t)));
        imagesetpixel($img, $x, $y, ($cr << 16) | ($cg << 8) | $cb);
    }
}

save(shrink($img, $big, $size), __DIR__.'/../build/icon.png');
