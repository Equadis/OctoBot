/** A local stand-in for the logon and world servers: enough protocol to log real collectors in. Test use only. */
import {createServer} from "node:net";
import {createHash,randomBytes} from "node:crypto";
import {bigIntToBytesLE,bytesToBigIntLE,modPow} from "../../dist/crypto/bigint.js";
import {computeSessionKey} from "../../dist/crypto/srp6.js";
import {VanillaHeaderCrypt} from "../../dist/crypto/header-crypt.js";
import {PacketReader,PacketWriter} from "../../dist/net/byte-buffer.js";
import {AUTH_OK,WorldOpcode} from "../../dist/protocol/opcodes.js";

const sha1=(...parts)=>createHash("sha1").update(Buffer.concat(parts)).digest();
const N_BYTES=Buffer.from("894B645E89E1535BBDAD5B8B290650530801B18EBFBF5E8FAB3C82872A3E9BB7","hex").reverse();
const N=bytesToBigIntLE(N_BYTES);
const G=7n;
const REALMS=["N'Zoth","Y'Shaarj","C'Thun"];

export async function startFakeRealm({password}){
 const keys=new Map(),worlds=new Map(),logins=new Map(),peak=new Map();
 const sockets=new Set();
 const track=socket=>{sockets.add(socket);socket.on("close",()=>sockets.delete(socket));socket.on("error",()=>{});};
 const listen=server=>new Promise(resolve=>server.listen(0,"127.0.0.1",()=>resolve(server.address().port)));

 const world=createServer(socket=>{
  track(socket);
  let buffer=Buffer.alloc(0),header=null,crypt=null,account=null;
  const send=(opcode,body)=>{
   if(socket.destroyed)return;
   const head=new PacketWriter().u16BE(body.length+2).u16LE(opcode).toBuffer();
   crypt?.encryptSend(head);
   socket.write(Buffer.concat([head,body]));
  };
  socket.on("fake-send",send);
  const handle=(opcode,body)=>{
   if(opcode===WorldOpcode.CMSG_AUTH_SESSION){
    const reader=new PacketReader(body);reader.u32LE();reader.u32LE();
    account=reader.cString().toUpperCase();
    crypt=new VanillaHeaderCrypt(keys.get(account));
    send(WorldOpcode.SMSG_AUTH_RESPONSE,Buffer.from([AUTH_OK]));
   }else if(opcode===WorldOpcode.CMSG_CHAR_ENUM){
    send(WorldOpcode.SMSG_CHAR_ENUM,new PacketWriter().u8(1).u64LE(1n).cString(account).bytes(Buffer.alloc(150)).toBuffer());
   }else if(opcode===WorldOpcode.CMSG_PLAYER_LOGIN){
    const open=worlds.get(account)??new Set();
    open.add(socket);worlds.set(account,open);
    logins.set(account,(logins.get(account)??0)+1);
    peak.set(account,Math.max(peak.get(account)??0,open.size));
    socket.on("close",()=>open.delete(socket));
    send(WorldOpcode.SMSG_LOGIN_VERIFY_WORLD,Buffer.alloc(20));
   }else if(opcode===WorldOpcode.CMSG_WHO){
    send(WorldOpcode.SMSG_WHO,new PacketWriter().u32LE(0).u32LE(1200).toBuffer());
   }else if(opcode===WorldOpcode.CMSG_PING){
    send(WorldOpcode.SMSG_PONG,new PacketWriter().u32LE(new PacketReader(body).u32LE()).toBuffer());
   }
  };
  socket.on("data",chunk=>{
   buffer=Buffer.concat([buffer,chunk]);
   for(;;){
    if(!header){
     if(buffer.length<6)return;
     const head=Buffer.from(buffer.subarray(0,6));crypt?.decryptRecv(head);
     header={opcode:head.readUInt32LE(2),length:head.readUInt16BE(0)-4};
     buffer=buffer.subarray(6);
    }
    if(buffer.length<header.length)return;
    const body=buffer.subarray(0,header.length),{opcode}=header;
    buffer=buffer.subarray(header.length);header=null;
    handle(opcode,body);
   }
  });
  send(WorldOpcode.SMSG_AUTH_CHALLENGE,new PacketWriter().u32LE(1234).toBuffer());
 });
 const worldPort=await listen(world);

 const auth=createServer(socket=>{
  track(socket);
  let username,salt,b,v,B;
  socket.on("data",data=>{
   if(data[0]===0){
    username=data.subarray(34,34+data[33]).toString().toUpperCase();
    salt=randomBytes(32);
    const x=bytesToBigIntLE(sha1(salt,sha1(Buffer.from(username+":"+password.toUpperCase()))));
    v=modPow(G,x,N);b=bytesToBigIntLE(randomBytes(19));
    B=bigIntToBytesLE((3n*v+modPow(G,b,N))%N,32);
    socket.write(Buffer.concat([Buffer.from([0,0,0]),B,Buffer.from([1,7,32]),N_BYTES,salt,Buffer.alloc(17)]));
   }else if(data[0]===1){
    const A=data.subarray(1,33),M1=data.subarray(33,53);
    const u=bytesToBigIntLE(sha1(A,B));
    const K=computeSessionKey(bigIntToBytesLE(modPow((bytesToBigIntLE(A)*modPow(v,u,N))%N,b,N),32));
    keys.set(username,K);
    socket.write(Buffer.concat([Buffer.from([1,0]),sha1(A,M1,K),Buffer.alloc(4)]));
   }else if(data[0]===0x10){
    const body=new PacketWriter().u32LE(0).u8(REALMS.length);
    for(const name of REALMS)body.u32LE(0).u8(0).cString(name).cString("127.0.0.1:"+worldPort).bytes(Buffer.alloc(4)).u8(1).u8(1).u8(1);
    const payload=body.toBuffer();
    const head=Buffer.from([0x10,0,0]);head.writeUInt16LE(payload.length,1);
    socket.write(Buffer.concat([head,payload]));
   }
  });
 });
 const authPort=await listen(auth);

 return {
  authPort,
  online:()=>[...worlds].filter(([,open])=>open.size).map(([account])=>account).sort(),
  logins:account=>logins.get(account)??0,
  peak:account=>peak.get(account)??0,
  /** Cut one account's world connection, as a server kick would. */
  drop(account){for(const socket of worlds.get(account)??[])socket.destroy();},
  /** Push a server packet to every logged-in account. */
  broadcast(opcode,body){
   for(const open of worlds.values())for(const socket of open)socket.emit("fake-send",opcode,body);
  },
  async close(){for(const socket of sockets)socket.destroy();await Promise.all([auth,world].map(server=>new Promise(resolve=>server.close(resolve))));},
 };
}
