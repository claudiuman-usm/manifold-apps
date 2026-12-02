<?php

namespace App\Providers;

use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        /*
         * The My Music desktop app (desktop/) loads the same pages in a
         * window of its own and says so in its user agent. Views drop the
         * hub's own chrome when it does — inside the app there is nothing to
         * navigate to and no one to sign out.
         */
        View::composer('*', function (\Illuminate\View\View $view) {
            $view->with('desktopApp', str_contains((string) request()->userAgent(), 'ManifoldMyMusic'));
        });
    }
}
