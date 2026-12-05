import "dotenv/config";
import { readFileSync } from "node:fs";
import { createPublicClient, http, parseAbi, type Hex } from "viem";
import { buildApp } from "./app.js";
import { MockMeIdProvider, RestMeIdProvider, parseAliases } from "./meid.js";

const rpcUrl = process.env.ME_RPC_URL ?? "http://127.0.0.1:8545";
const deployments = JSON.parse(readFileSync(process.env.DEPLOYMENTS_FILE ?? "../../deployments/local.json", "utf8"));
const client = createPublicClient({ transport: http(rpcUrl) });
const chainId = await client.getChainId();
const identityAbi = parseAbi([
  "function nonces(address) view returns (uint256)",
  "function meIdKeyOf(address) view returns (uint256)",
]);

// "rest" queries the ME hub's REST API for real (D-015); "sdk" is kept as an alias of "rest" for old .env files.
const provider = process.env.MEID_PROVIDER ?? "mock";
const meId =
  provider === "rest" || provider === "sdk"
    ? new RestMeIdProvider(process.env.ME_REST_URL ?? "http://118.175.0.249:1317")
    : new MockMeIdProvider(parseAliases(process.env.MEID_ALIASES));

const app = buildApp({
  registrarPrivateKey: process.env.REGISTRAR_PRIVATE_KEY as Hex,
  chainId,
  identityRegistry: deployments.IdentityRegistry,
  meId,
  rpcUrl,
  readNonce: (account) =>
    client.readContract({ address: deployments.IdentityRegistry, abi: identityAbi, functionName: "nonces", args: [account] }),
  readMeIdKey: (account) =>
    client.readContract({ address: deployments.IdentityRegistry, abi: identityAbi, functionName: "meIdKeyOf", args: [account] }),
  dataFile: process.env.BACKEND_DATA_FILE ?? "data/store.json",
});

const port = Number(process.env.BACKEND_PORT ?? 8787);
await app.listen({ port, host: "0.0.0.0" });
console.log(`CredPass backend on :${port} (chain ${chainId}, ME ID provider: ${meId.name})`);
