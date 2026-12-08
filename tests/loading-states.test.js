import assert from "node:assert/strict";
import React from "react";
globalThis.React = React;
import { renderToStaticMarkup } from "react-dom/server";
import {
  MIN_LOADING_MS,
  MAX_ANIMATION_MS,
  createTimedRunner,
  createKeyedTimedRunner,
} from "../lib/hooks/use-timed-loading";
import {
  LoadingButton,
  InlineLoadingStatus,
  CardListSkeleton,
  PageSkeleton,
} from "../components/ui/LoadingIndicator";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTests() {
  console.log("==================================================");
  console.log("🧪 RUNNING LOADING STATES & 1-SECOND CAP TEST SUITE");
  console.log("==================================================\n");

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`  ✅ PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ FAIL: ${name}`);
      console.error(err);
      failed++;
    }
  }

  await test("Constants match 300-500ms min and 1000ms max animation policy", () => {
    assert.ok(MIN_LOADING_MS >= 300 && MIN_LOADING_MS <= 500);
    assert.equal(MAX_ANIMATION_MS, 1000);
  });

  await test("Fast operation shows loading immediately and stays visible for ~350ms", async () => {
    const phases = [];
    const runner = createTimedRunner({
      minDurationMs: 350,
      maxAnimationMs: 1000,
      onPhaseChange: (p) => phases.push(p),
    });

    const start = Date.now();
    const resPromise = runner.run(async () => {
      await sleep(25);
      return "fast-ok";
    });

    assert.equal(runner.getPhase(), "animating");
    assert.equal(runner.isPending(), true);

    const res = await resPromise;
    const elapsed = Date.now() - start;

    assert.equal(res, "fast-ok");
    assert.ok(elapsed >= 320, `Expected >= 320ms anti-flicker, got ${elapsed}ms`);
    assert.ok(elapsed < 900, `Expected < 900ms, got ${elapsed}ms`);
    assert.equal(runner.getPhase(), "idle");
    assert.equal(runner.isPending(), false);
    assert.deepEqual(phases, ["animating", "idle"]);
  });

  await test("Slow operation (>1s) stops animation at 1s and switches to still_processing without terminating work", async () => {
    const phases = [];
    let completedRealWork = false;
    const runner = createTimedRunner({
      minDurationMs: 350,
      maxAnimationMs: 200, // scaled for fast deterministic CI test
      onPhaseChange: (p) => phases.push(p),
    });

    const promise = runner.run(async () => {
      await sleep(420);
      completedRealWork = true;
      return "slow-ok";
    });

    assert.equal(runner.getPhase(), "animating");
    await sleep(260);
    assert.equal(runner.getPhase(), "still_processing");
    assert.equal(runner.isPending(), true);
    assert.equal(completedRealWork, false);

    const res = await promise;
    assert.equal(res, "slow-ok");
    assert.equal(completedRealWork, true);
    assert.equal(runner.getPhase(), "idle");
    assert.equal(runner.isPending(), false);
    assert.deepEqual(phases, ["animating", "still_processing", "idle"]);
  });

  await test("Real 1000ms default cap transitions animating -> still_processing at ~1s", async () => {
    const phases = [];
    const runner = createTimedRunner({
      onPhaseChange: (p) => phases.push(p),
    });

    const promise = runner.run(async () => {
      await sleep(1180);
      return "done-after-1s";
    });

    assert.equal(runner.getPhase(), "animating");
    await sleep(900);
    assert.equal(runner.getPhase(), "animating");
    await sleep(180);
    assert.equal(runner.getPhase(), "still_processing");
    assert.equal(runner.isPending(), true);

    const result = await promise;
    assert.equal(result, "done-after-1s");
    assert.equal(runner.getPhase(), "idle");
    assert.deepEqual(phases, ["animating", "still_processing", "idle"]);
  });

  await test("Failed async operation resets loading state cleanly via finally", async () => {
    const runner = createTimedRunner({ minDurationMs: 100, maxAnimationMs: 500 });
    await assert.rejects(
      runner.run(async () => {
        await sleep(20);
        throw new Error("Simulated DB failure");
      }),
      /Simulated DB failure/
    );
    assert.equal(runner.getPhase(), "idle");
    assert.equal(runner.isPending(), false);
  });

  await test("Duplicate clicks are blocked while an operation is pending", async () => {
    let executions = 0;
    const runner = createTimedRunner({ minDurationMs: 120, maxAnimationMs: 500 });

    const p1 = runner.run(async () => {
      executions += 1;
      await sleep(80);
      return "first";
    });
    const p2 = runner.run(async () => {
      executions += 1;
      return "duplicate";
    });

    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(executions, 1);
    assert.equal(r1, "first");
    assert.equal(r2, undefined);
  });

  await test("Superseding filter runner allows newer filter query while keeping latest loading state", async () => {
    const runner = createTimedRunner({
      minDurationMs: 80,
      maxAnimationMs: 500,
      allowSupersede: true,
    });

    const p1 = runner.run(async () => {
      await sleep(40);
      return "stale";
    });
    await sleep(15);
    const p2 = runner.run(async () => {
      await sleep(120);
      return "fresh";
    });

    const r1 = await p1;
    assert.equal(r1, "stale");
    // Runner must still be pending because p2 is still running
    assert.equal(runner.isPending(), true);

    const r2 = await p2;
    assert.equal(r2, "fresh");
    assert.equal(runner.isPending(), false);
  });

  await test("Keyed runner keeps independent buttons/rows isolated", async () => {
    const runner = createKeyedTimedRunner({ minDurationMs: 80, maxAnimationMs: 150 });

    const pA = runner.run("row-a", async () => {
      await sleep(240);
      return "a";
    });
    const pB = runner.run("row-b", async () => {
      await sleep(30);
      return "b";
    });
    // Duplicate click on row-a is blocked
    const pADup = runner.run("row-a", async () => "a-dup");

    assert.equal(runner.getPhase("row-a"), "animating");
    assert.equal(runner.getPhase("row-b"), "animating");

    assert.equal(await pADup, undefined);
    assert.equal(await pB, "b");
    assert.equal(runner.getPhase("row-b"), "idle");
    assert.equal(runner.isPending("row-a"), true);

    await sleep(120);
    assert.equal(runner.getPhase("row-a"), "still_processing");
    assert.equal(await pA, "a");
    assert.equal(runner.getPhase("row-a"), "idle");
  });

  await test("LoadingButton renders idle, animating, and still_processing states accessibly without spin after 1s", () => {
    const idleHtml = renderToStaticMarkup(
      React.createElement(
        LoadingButton,
        { phase: "idle", loadingText: "Saving...", stillProcessingText: "Still saving..." },
        "Save Profile"
      )
    );
    assert.ok(idleHtml.includes("Save Profile"));
    assert.ok(idleHtml.includes('aria-busy="false"'));
    assert.ok(!idleHtml.includes("disabled"));
    assert.ok(!idleHtml.includes("animate-spin"));

    const animHtml = renderToStaticMarkup(
      React.createElement(
        LoadingButton,
        { phase: "animating", loadingText: "Saving...", stillProcessingText: "Still saving..." },
        "Save Profile"
      )
    );
    assert.ok(animHtml.includes("Saving..."));
    assert.ok(animHtml.includes("animate-spin"));
    assert.ok(animHtml.includes('aria-busy="true"'));
    assert.ok(animHtml.includes("disabled"));
    assert.ok(animHtml.includes("invisible"), "Preserves idle content width/height via invisible grid layer");

    const stillHtml = renderToStaticMarkup(
      React.createElement(
        LoadingButton,
        { phase: "still_processing", loadingText: "Saving...", stillProcessingText: "Still saving..." },
        "Save Profile"
      )
    );
    assert.ok(stillHtml.includes("Still saving..."));
    assert.ok(!stillHtml.includes("animate-spin"), "Spinner animation must stop after 1s");
    assert.ok(stillHtml.includes('aria-busy="true"'));
    assert.ok(stillHtml.includes("disabled"));
  });

  await test("InlineLoadingStatus, CardListSkeleton, and PageSkeleton stop animating in still_processing phase", () => {
    const statusAnim = renderToStaticMarkup(
      React.createElement(InlineLoadingStatus, { phase: "animating", loadingText: "Updating..." })
    );
    assert.ok(statusAnim.includes("animate-spin"));
    assert.ok(statusAnim.includes("Updating..."));

    const statusStill = renderToStaticMarkup(
      React.createElement(InlineLoadingStatus, {
        phase: "still_processing",
        loadingText: "Updating...",
        stillProcessingText: "Still processing...",
      })
    );
    assert.ok(!statusStill.includes("animate-spin"));
    assert.ok(statusStill.includes("Still processing..."));

    const listAnim = renderToStaticMarkup(
      React.createElement(CardListSkeleton, { phase: "animating", count: 2 })
    );
    assert.ok(listAnim.includes("animate-pulse"));

    const listStill = renderToStaticMarkup(
      React.createElement(CardListSkeleton, { phase: "still_processing", count: 2 })
    );
    assert.ok(!listStill.includes("animate-pulse"));
    assert.ok(listStill.includes("Still loading records..."));

    const pageSkel = renderToStaticMarkup(
      React.createElement(PageSkeleton, { title: "Loading dashboard..." })
    );
    assert.ok(pageSkel.includes("Loading dashboard..."));
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
