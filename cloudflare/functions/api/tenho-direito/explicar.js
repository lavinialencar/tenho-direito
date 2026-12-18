import { explicar } from "../../_agente.js";
export const onRequestPost = ({ request, env }) => explicar(request, env);
