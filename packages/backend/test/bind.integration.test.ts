// Integration: a Registrar signature produced by the backend is accepted by the real
// IdentityRegistry contract on a local anvil chain. Skips if anvil/forge are not installed.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";
import { createPublicClient, createWalletClient, http, parseAbi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { buildApp, bindRequestMessage } from "../src/app.js";
import { MockMeIdProvider } from "../src/meid.js";

const PORT = 8611;
const RPC = `http://127.0.0.1:${PORT}`;
// anvil default keys (public)
const DEPLOYER_PK = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as Hex;
const REGISTRAR_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as Hex;
const USER_PK = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" as Hex;
const contractsDir = resolve(import.meta.dirname, "../../contracts");
const abi = parseAbi([
  "function bind(uint256 meIdKey, uint256 deadline, bytes registrarSig)",
  "function meIdKeyOf(address) view returns (uint256)",
  "function nonces(address) view returns (uint256)",
]);

function hasTool(name: string) {
  try {
    execFileSync(name, ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
const enabled = hasTool("anvil") && hasTool("forge");

let anvil: ChildProcess | undefined;
let identity: `0x${string}`;

describe.skipIf(!enabled)("registrar signature accepted on chain", () => {
  beforeAll(async () => {
    anvil = spawn("anvil", ["--port", String(PORT), "--silent"], { stdio: "ignore" });
    const pc = createPublicClient({ chain: foundry, transport: http(RPC) });
    for (let i = 0; i < 50; i++) {
      try {
        await pc.getChainId();
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    const registrar = privateKeyToAccount(REGISTRAR_PK).address;
    const deployer = privateKeyToAccount(DEPLOYER_PK).address;
    const out = execFileSync(
      "forge",
      ["create", "src/IdentityRegistry.sol:IdentityRegistry", "--rpc-url", RPC, "--private-key", DEPLOYER_PK,
        "--broadcast", "--constructor-args", registrar, deployer],
      { cwd: contractsDir, encoding: "utf8" },
    );
    identity = out.match(/Deployed to: (0x[0-9a-fA-F]{40})/)![1] as `0x${string}`;
  }, 120_000);

  afterAll(() => {
    anvil?.kill();
  });

  it("binds with the backend-issued EIP-712 signature", async () => {
    const pc = createPublicClient({ chain: foundry, transport: http(RPC) });
    const user = privateKeyToAccount(USER_PK);
    const app = buildApp({
      registrarPrivateKey: REGISTRAR_PK,
      chainId: await pc.getChainId(),
      identityRegistry: identity,
      meId: new MockMeIdProvider(),
      rpcUrl: RPC,
      readNonce: (a) => pc.readContract({ address: identity, abi, functionName: "nonces", args: [a] }),
    });
    const issuedAt = Math.floor(Date.now() / 1000);
    const signature = await user.signMessage({ message: bindRequestMessage(user.address, issuedAt) });
    const res = await app.inject({ method: "POST", url: "/registrar/bind-auth", payload: { evmAddress: user.address, issuedAt, signature } });
    expect(res.statusCode).toBe(200);
    const auth = res.json();

    const wc = createWalletClient({ account: user, chain: foundry, transport: http(RPC) });
    const hash = await wc.writeContract({
      address: identity,
      abi,
      functionName: "bind",
      args: [BigInt(auth.meIdKey), BigInt(auth.deadline), auth.signature],
    });
    const receipt = await pc.waitForTransactionReceipt({ hash });
    expect(receipt.status).toBe("success");
    expect(await pc.readContract({ address: identity, abi, functionName: "meIdKeyOf", args: [user.address] })).toBe(
      BigInt(auth.meIdKey),
    );
  }, 60_000);
});
