<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Testing\TestResponse;

abstract class TestCase extends BaseTestCase
{
    /**
     * Send a request to the application and reset auth guards afterwards.
     *
     * Production runs each request in a fresh application lifecycle, so cached
     * Sanctum guard users from one request must not leak into the next request
     * inside a single test.
     */
    public function call($method, $uri, $parameters = [], $cookies = [], $files = [], $server = [], $content = null)
    {
        /** @var TestResponse $response */
        $response = parent::call($method, $uri, $parameters, $cookies, $files, $server, $content);

        $this->app['auth']->forgetGuards();

        return $response;
    }
}
