export const families = [
  { name: "服务端", label: "Java · Spring Cloud · NestJS", position: [19.62, 48.91] },
  { name: "前端与小程序", label: "React · Vue · Taro", position: [65.49, 19.55] },
  { name: "数据与系统", label: "Python · Rust", position: [73.98, 68.11] },
] as const;

export type TechGroup = {
  name: string;
  family: number;
  rows: { category: string; frameworks: string[] }[];
};

export const stack: TechGroup[] = [
  { name: "Java", family: 0, rows: [
    { category: "应用框架", frameworks: ["Spring Boot", "Spring MVC", "Spring WebFlux"] },
    { category: "数据访问", frameworks: ["MyBatis", "MyBatis-Plus", "Spring Data JPA"] },
    { category: "安全与构建", frameworks: ["Spring Security", "Maven", "Gradle"] },
  ] },
  { name: "微服务架构", family: 0, rows: [
    { category: "服务治理", frameworks: ["Spring Cloud", "Spring Cloud Alibaba", "Nacos", "Sentinel"] },
    { category: "网关与通信", frameworks: ["Spring Cloud Gateway", "OpenFeign", "Apache Dubbo", "gRPC"] },
    { category: "消息与观测", frameworks: ["Kafka", "RocketMQ", "OpenTelemetry"] },
  ] },
  { name: "NestJS", family: 0, rows: [
    { category: "语言与运行时", frameworks: ["TypeScript", "Node.js"] },
    { category: "HTTP 适配器", frameworks: ["Express", "Fastify"] },
    { category: "数据访问", frameworks: ["TypeORM", "Prisma"] },
  ] },
  { name: "Web 前端", family: 1, rows: [
    { category: "语言", frameworks: ["HTML", "CSS", "JavaScript", "TypeScript"] },
    { category: "UI 框架", frameworks: ["React", "Vue", "Next.js", "Nuxt"] },
    { category: "构建与样式", frameworks: ["Vite", "Tailwind CSS", "Sass"] },
  ] },
  { name: "小程序与 Taro", family: 1, rows: [
    { category: "微信原生", frameworks: ["WXML", "WXSS", "WXS"] },
    { category: "跨端框架", frameworks: ["Taro", "uni-app"] },
    { category: "组件库", frameworks: ["Taro UI", "WeUI", "Vant Weapp"] },
  ] },
  { name: "Python", family: 2, rows: [
    { category: "Web 框架", frameworks: ["FastAPI", "Django", "Flask"] },
    { category: "数据计算", frameworks: ["NumPy", "pandas", "Polars"] },
    { category: "任务调度", frameworks: ["Celery", "Apache Airflow"] },
  ] },
  { name: "Rust", family: 2, rows: [
    { category: "异步运行时", frameworks: ["Tokio"] },
    { category: "Web 框架", frameworks: ["Axum", "Actix Web"] },
    { category: "工具与数据", frameworks: ["Cargo", "Serde", "SQLx"] },
  ] },
];

export const ringText = "Java · Spring Cloud · NestJS · React · Taro · Python · Rust ·";
