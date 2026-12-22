<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Three stars become two levels: 1 = like, 2 = super like.
 *
 * Everything that was three stars was a favourite, so it becomes a super like;
 * one and two stars both meant "I like this", so they collapse into a like.
 * The order matters — old twos are demoted before old threes take their place.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('music_videos')->where('rating', 2)->update(['rating' => 1]);
        DB::table('music_videos')->where('rating', 3)->update(['rating' => 2]);

        // A saved playlist keeps the library filter that built it. The old
        // levels meant "this many stars and up", so three stars becomes the
        // super like and the looser two map onto "liked at all".
        $this->mapPlaylistFilters(['3' => '2', '2' => 'rated', '1' => 'rated']);
    }

    /**
     * Best effort: a super like goes back to three stars, a like to one.
     * The old split between one and two stars is gone for good.
     */
    public function down(): void
    {
        DB::table('music_videos')->where('rating', 2)->update(['rating' => 3]);
        $this->mapPlaylistFilters(['2' => '3', 'rated' => 'rated']);
    }

    /** Rewrite the stored `rate` of every saved playlist filter. */
    private function mapPlaylistFilters(array $map): void
    {
        foreach (DB::table('music_playlists')->whereNotNull('filter_json')->get(['id', 'filter_json']) as $row) {
            $filter = json_decode($row->filter_json, true);
            if (! is_array($filter) || ! isset($filter['rate'])) {
                continue;
            }

            $rate = (string) $filter['rate'];
            if (! array_key_exists($rate, $map) || $map[$rate] === $rate) {
                continue;
            }

            $filter['rate'] = $map[$rate];
            DB::table('music_playlists')->where('id', $row->id)->update(['filter_json' => json_encode($filter)]);
        }
    }
};
