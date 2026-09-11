import {
  createRouter,
  createWebHistory,
  RouteRecordRaw,
  RouteLocationNormalized,
} from "vue-router";

const routes: Array<RouteRecordRaw> = [
  {
    path: "/",
    name: "Home",
    component: () => import("../views/index.vue"),
  },
  {
    path: "/import",
    name: "Import",
    component: () => import("../views/import.vue"),
  },
  {
    path: "/chess",
    name: "Chess",
    component: () => import("../views/chess.vue"),
  },
  {
    path: "/editor",
    name: "Editor",
    component: () => import("../views/editor.vue"),
  },
  {
    path: "/path-editor",
    name: "PathEditor",
    component: () => import("../views/path-editor.vue"),
  },
  {
    path: "/factory",
    name: "Factory",
    component: () => import("../views/factory.vue"),
  },
  {
    path: "/museum",
    name: "Museum",
    component: () => import("../views/museum.vue"),
  },
  {
    path: "/cesium-indoor",
    name: "CesiumIndoor",
    component: () => import("../views/cesium-indoor.vue"),
  },
  {
    path: "/ply-model",
    name: "PlyModel",
    component: () => import("../views/ply-model.vue"),
  },
  {
    path: "/splat-home-scan",
    name: "SplatHomeScan",
    component: () => import("../views/splat-home-scan.vue"),
  },
  {
    path: "/splat-z1",
    name: "SplatZ1",
    component: () => import("../views/splat-z1.vue"),
  },
  {
    path: "/:catchAll(.*)",
    redirect: "/",
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.afterEach(
  (to: RouteLocationNormalized, from: RouteLocationNormalized) => {
    window.scrollTo(0, 0);
  }
);

export default router;
