# Arcane 密码管理器 —— 详细设计说明书

**版本**: 1.0
**日期**: 2026-06-09
**状态**: 草稿

---

## 目录

1. [5层加密流水线 (5-Layer Encryption Pipeline)](#1-5层加密流水线)
2. [用户认证流程 (User Authentication Flow)](#2-用户认证流程)
3. [密码保险库 CRUD](#3-密码保险库-crud)
4. [密码生成器](#4-密码生成器)
5. [导出/导入](#5-导出导入)
6. [数据结构定义](#6-数据结构定义)
7. [错误处理](#7-错误处理)

---

## 1. 5层加密流水线

### 1.1 架构总览

```
                加密流程 (Encryption)
                        
    明文密码
       │
       ▼
┌───────────────┐
│  1. Argon2id  │  从主密码派生 256-bit 密钥 K1
│      KDF      │  参数: m=19456, t=2, p=1
└───────┬───────┘
       │ K1 + 随机盐(32B)
       ▼
┌───────────────┐
│ 2. AES-256-GCM│  第一层加密，生成密文 + 认证标签
│  加密         │  IV: 12字节随机
└───────┬───────┘
       │ IV + 密文 + 认证标签(16B)
       ▼
┌───────────────┐
│ 3. Serpent-256│  第二层加密，CBC模式
│  加密         │  IV: 16字节随机
└───────┬───────┘
       │ IV + 双重密文
       ▼
┌───────────────┐
│ 4. HMAC-SHA512│  完整性保护，签名
│  签名         │  使用派生密钥的不同部分
└───────┬───────┘
       │ 双重密文 + HMAC(64B)
       ▼
┌───────────────┐
│ 5. Shamir SS  │  密钥拆分 (N=5, M=3)
│  密钥分片     │  需要至少3片才能恢复密钥
└───────┬───────┘
       │ 密文 + 盐 + IVs + HMAC + 密钥分片
       ▼
    存储到 SQLite

                解密流程 (Decryption) 反向执行
                
    从 DB 读取
       │
       ▼
    Shamir 恢复密钥 ← 至少3个分片
       │
       ▼
    HMAC 验证完整性 (失败则拒绝)
       │
       ▼
    Serpent-256 解密
       │
       ▼
    AES-256-GCM 解密 (认证标签验证)
       │
       ▼
    返回明文

```

### 1.2 第一层: Argon2id 密钥派生

#### 参数定义

```
内存成本 (memory):      19456 KB (约 19 MB)
迭代次数 (iterations):   2
并行度 (parallelism):   1
输出长度 (hashLength):  32 字节 (256 bits)
盐长度 (saltLength):    32 字节 (256 bits)
```

#### 伪代码

```
FUNCTION Argon2idDerive(masterPassword: string, salt?: Buffer):
    INPUT:
        masterPassword: UTF-8 编码的用户主密码
        salt: 可选，已有的盐值(解密时使用)
    
    STEP 1: 如果未提供盐值，生成 32 字节密码学安全随机盐
        IF salt is NULL THEN
            salt = crypto.randomBytes(32)
        END IF
    
    STEP 2: 转换密码为 Buffer
        passwordBuffer = Buffer.from(masterPassword, 'utf8')
    
    STEP 3: 调用 Argon2id
        derivedKey = argon2.hashRaw(
            passwordBuffer,
            salt,
            {
                memoryCost: 19456,
                timeCost: 2,
                parallelism: 1,
                hashLength: 32,
                type: Argon2Type.id
            }
        )
    
    STEP 4: 派生多个子密钥(使用 HKDF 扩展)
        // 从 32 字节派生 5 个不同用途的密钥
        [k1_aes, k2_serpent, k3_hmac] = hkdfExpand(
            derivedKey,
            salt: salt,
            info: "arcane-v1-encryption",
            outputLength: 32 + 32 + 64  // AES:32 + Serpent:32 + HMAC:64
        )
    
    OUTPUT:
        result = {
            salt: salt,              // 32 bytes，需要存储
            derivedKey: derivedKey,  // 32 bytes，主派生密钥
            aesKey: k1_aes,         // 32 bytes，AES-256 密钥
            serpentKey: k2_serpent, // 32 bytes，Serpent-256 密钥
            hmacKey: k3_hmac        // 64 bytes，HMAC-SHA512 密钥
        }
        RETURN result
    END FUNCTION
```

#### 输入输出规范

| 输入 | 类型 | 长度 | 说明 |
|------|------|------|------|
| masterPassword | string | 可变 | 用户主密码，UTF-8编码 |
| salt | Buffer | 0 或 32 字节 | 可选，解密时传入已有盐 |

| 输出 | 类型 | 长度 | 说明 |
|------|------|------|------|
| salt | Buffer | 32 字节 | 随机盐，需要存储 |
| derivedKey | Buffer | 32 字节 | 主派生密钥 |
| aesKey | Buffer | 32 字节 | AES-256 密钥 |
| serpentKey | Buffer | 32 字节 | Serpent-256 密钥 |
| hmacKey | Buffer | 64 字节 | HMAC-SHA512 密钥 |

### 1.3 第二层: AES-256-GCM 加密

#### 算法参数

```
密钥长度: 256 bits (32 bytes)
IV 长度: 12 bytes (NIST 推荐用于 GCM 模式)
认证标签长度: 16 bytes (128 bits)
模式: GCM (Galois/Counter Mode) —— 提供加密 + 认证
```

#### 伪代码 - 加密

```
FUNCTION AesGcmEncrypt(plaintext: Buffer, key: Buffer):
    INPUT:
        plaintext: 待加密明文
        key: 32 字节 AES-256 密钥
    
    STEP 1: 生成 12 字节随机 IV
        iv = crypto.randomBytes(12)
    
    STEP 2: 创建 cipher 对象
        cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
    
    STEP 3: 加密
        ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
    
    STEP 4: 获取认证标签
        authTag = cipher.getAuthTag()  // 16 字节
    
    OUTPUT:
        result = {
            iv: iv,              // 12 bytes，需要存储
            ciphertext: ciphertext,
            authTag: authTag     // 16 bytes，需要存储
        }
        RETURN result
    END FUNCTION
```

#### 伪代码 - 解密

```
FUNCTION AesGcmDecrypt(ciphertext: Buffer, key: Buffer, iv: Buffer, authTag: Buffer):
    INPUT:
        ciphertext: AES 密文
        key: 32 字节 AES-256 密钥
        iv: 12 字节 IV
        authTag: 16 字节认证标签
    
    STEP 1: 创建 decipher 对象
        decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    
    STEP 2: 设置认证标签
        TRY
            decipher.setAuthTag(authTag)
        CATCH error
            // 标签设置失败，密钥错误或数据被篡改
            THROW new AuthenticationError('AES auth tag verification failed')
        END TRY
    
    STEP 3: 解密
        TRY
            plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()])
        CATCH error
            THROW new AuthenticationError('AES decryption failed: data tampered')
        END TRY
    
    OUTPUT: plaintext
    END FUNCTION
```

#### 错误处理

- 如果认证标签验证失败，立即抛出 `AuthenticationError`
- 不返回部分数据，防止定时攻击

### 1.4 第三层: Serpent-256 加密

#### 算法参数

```
分组密码: Serpent
密钥长度: 256 bits (32 bytes)
分组大小: 128 bits (16 bytes)
IV 长度: 16 bytes (与分组大小相同)
模式: CBC (Cipher Block Chaining)
填充: PKCS#7
轮函数: 32 轮 (全安全)
```

#### 密钥编排伪代码

```
FUNCTION SerpentKeySchedule(key: Buffer):
    INPUT: 32 字节原始密钥
    
    STEP 1: 填充密钥到 32 个 128-bit 子密钥
        // Serpent 规范: 将密钥补齐到 256 bits 然后分成 8 个 32-bit 块
        keyPadded = padToNbits(key, 256)
        blocks = splitIntoBlocks(keyPadded, 32bits)  // 8 blocks
    
    STEP 2: 生成 132 个 32-bit 字 (K0 ... K131)
        FOR i FROM 8 TO 131:
            Ki = rotateLeft( K(i-8) XOR K(i-5) XOR K(i-3) XOR K(i-1) XOR PHI XOR i, 13 )
        END FOR
    
    STEP 3: 生成 32 个轮密钥 (每个 128 bits = 4 个 32-bit 字)
        FOR r FROM 0 TO 31:
            roundKey[r] = { K(4*r), K(4*r+1), K(4*r+2), K(4*r+3) }
        END FOR
    
    OUTPUT: 32 个轮密钥数组
    END FUNCTION
```

#### 加密伪代码 (CBC 模式)

```
FUNCTION SerpentCbcEncrypt(plaintext: Buffer, key: Buffer):
    INPUT:
        plaintext: 待加密数据(来自 AES 输出)
        key: 32 字节 Serpent 密钥
    
    STEP 1: 生成 16 字节随机 IV
        iv = crypto.randomBytes(16)
    
    STEP 2: 密钥编排生成轮密钥
        roundKeys = SerpentKeySchedule(key)
    
    STEP 3: PKCS#7 填充到 16 字节倍数
        paddedData = pkcs7Pad(plaintext, blockSize=16)
    
    STEP 4: CBC 加密
        blockCount = paddedData.length / 16
        currentBlock = iv
        ciphertext = Buffer.alloc(paddedData.length)
    
        FOR i FROM 0 TO blockCount - 1:
            block = paddedData.slice(i*16, (i+1)*16)
            xorBlock = block XOR currentBlock
            encryptedBlock = SerpentEncryptBlock(xorBlock, roundKeys)
            encryptedBlock.copy(ciphertext, i*16)
            currentBlock = encryptedBlock
        END FOR
    
    OUTPUT:
        result = {
            iv: iv,
            ciphertext: ciphertext
        }
        RETURN result
    END FUNCTION
```

#### 解密伪代码 (CBC 模式)

```
FUNCTION SerpentCbcDecrypt(ciphertext: Buffer, key: Buffer, iv: Buffer):
    INPUT:
        ciphertext: Serpent 密文
        key: 32 字节密钥
        iv: 16 字节初始向量
    
    STEP 1: 密钥编排
        roundKeys = SerpentKeySchedule(key)
    
    STEP 2: CBC 解密
        blockCount = ciphertext.length / 16
        plaintextPadded = Buffer.alloc(ciphertext.length)
        previousBlock = iv
    
        FOR i FROM 0 TO blockCount - 1:
            currentBlock = ciphertext.slice(i*16, (i+1)*16)
            decryptedBlock = SerpentDecryptBlock(currentBlock, roundKeys)
            plaintextBlock = decryptedBlock XOR previousBlock
            plaintextBlock.copy(plaintextPadded, i*16)
            previousBlock = currentBlock
        END FOR
    
    STEP 3: 去除 PKCS#7 填充
        plaintext = pkcs7Unpad(plaintextPadded, blockSize=16)
    
    OUTPUT: plaintext
    END FUNCTION
```

### 1.5 第四层: HMAC-SHA512 完整性验证

#### 参数定义

```
哈希算法: SHA-512
HMAC 密钥长度: 64 bytes (512 bits)
输出长度: 64 bytes (512 bits)
比较方式: 恒定时间比较 (防止时序攻击)
```

#### 伪代码 - 签名

```
FUNCTION HmacSign(data: Buffer, key: Buffer):
    INPUT:
        data: 需要保护完整性的数据(AES+Serpent 密文 + IVs)
        key: 64 字节 HMAC 密钥
    
    STEP 1: 创建 HMAC
        hmac = crypto.createHmac('sha512', key)
    
    STEP 2: 更新数据
        hmac.update(data)
    
    STEP 3: 计算摘要
        signature = hmac.digest()  // 64 字节
    
    OUTPUT: signature
    END FUNCTION
```

#### 伪代码 - 验证

```
FUNCTION HmacVerify(data: Buffer, signature: Buffer, key: Buffer):
    INPUT:
        data: 接收到的数据
        signature: 接收到的签名
        key: 64 字节 HMAC 密钥
    
    STEP 1: 重新计算期望签名
        expectedSignature = HmacSign(data, key)
    
    STEP 2: 恒定时间比较
        // 时间恒定，防止时序攻击
        equal = crypto.timingSafeEqual(expectedSignature, signature)
    
    OUTPUT: equal 为 true 则验证通过，否则失败
    END FUNCTION
```

### 1.6 第五层: Shamir 秘密共享 (N=5, M=3)

#### 参数定义

```
分片总数 N: 5
最小需要分片数 M: 3
有限域: GF(2^8) (每个元素 0-255)
多项式次数: M-1 = 2
```

#### GF(2^8) 算术

```
// 不可约多项式: x^8 + x^4 + x^3 + x + 1 (AES 标准)
// 预计算对数表和指数表

PRECOMPUTE:
    expTable[256]  // expTable[i] = g^i mod poly
    logTable[256]  // logTable[g^i] = i

FUNCTION GfAdd(a: number, b: number):
    // 加法就是异或
    RETURN a XOR b
END FUNCTION

FUNCTION GfSub(a: number, b: number):
    // GF(2^8) 中加法=减法
    RETURN a XOR b
END FUNCTION

FUNCTION GfMul(a: number, b: number):
    IF a == 0 OR b == 0:
        RETURN 0
    END IF
    index = (logTable[a] + logTable[b]) % 255
    RETURN expTable[index]
END FUNCTION

FUNCTION GfDiv(a: number, b: number):
    // 除法: a * b^(255-2) = a * b^(-1)
    IF b == 0:
        THROW division by zero
    END IF
    index = (logTable[a] - logTable[b]) mod 255
    IF index < 0:
        index = index + 255
    END IF
    RETURN expTable[index]
END FUNCTION
```

#### 拆分算法 (M=3, N=5)

```
FUNCTION ShamirSplit(secret: Buffer, N=5, M=3):
    INPUT:
        secret: 需要拆分的密钥(32+32+64 = 128 字节)
        N: 总分片数
        M: 恢复所需最小分片数
    
    OUTPUT: N 个分片，每个分片包含 (x, y1, y2, ..., yk)
            其中 k = 密钥字节数
            每个分片长度 = 1 (x) + secret.length (y's) = 129 字节
    
    STEP 1: 对每个秘密字节构造二次多项式
        // f(x) = a0 + a1*x + a2*x^2  mod GF(2^8)
        // 其中 a0 = 秘密字节，a1, a2 随机
    
    FOR each byteIndex FROM 0 TO secret.length - 1:
        a0 = secret[byteIndex]
        a1 = randomUint8()  // 随机系数
        a2 = randomUint8()  // 随机系数
        coefficients[byteIndex] = [a0, a1, a2]
    END FOR
    
    STEP 2: 为每个分片计算 y 值 (x = 1..N)
    FOR x FROM 1 TO N:
        for each byteIndex:
            // 计算 f(x) = a0 + a1*x + a2*x^2
            [a0, a1, a2] = coefficients[byteIndex]
            y = GfAdd( GfAdd(a0, GfMul(a1, x)), GfMul(a2, GfMul(x, x)) )
            fragment[x-1].y[byteIndex] = y
        fragment[x-1].x = x
    END FOR
    
    OUTPUT: fragments[] 长度 N
    END FUNCTION
```

#### 组合算法 (拉格朗日插值)

```
FUNCTION ShamirCombine(fragments: Fragment[], M=3):
    INPUT: M 个或更多分片
    OUTPUT: 恢复出的原始密钥
    
    STEP 1: 至少需要 M 个分片
    IF fragments.length < M:
        THROW new Error(`Need at least ${M} fragments to recover secret`)
    END IF
    
    STEP 2: 只取前 M 个分片
    selected = fragments.slice(0, M)
    
    STEP 3: 预计算拉格朗日基多项式在 x=0 处的值
    FOR i FROM 0 TO M-1:
        xi = selected[i].x
        numerator = 1
        denominator = 1
        
        FOR j FROM 0 TO M-1:
            IF i != j:
                xj = selected[j].x
                numerator = GfMul(numerator, GfSub(0, xj))  // (0 - xj)
                denominator = GfMul(denominator, GfSub(xi, xj))  // (xi - xj)
            END IF
        END FOR
        
        lagrangeInterpolation[i] = GfDiv(numerator, denominator)
    END FOR
    
    STEP 4: 恢复每个字节
    secretLength = selected[0].y.length
    secret = Buffer.alloc(secretLength)
    
    FOR byteIndex FROM 0 TO secretLength - 1:
        result = 0
        FOR i FROM 0 TO M-1:
            yi = selected[i].y[byteIndex]
            term = GfMul(yi, lagrangeInterpolation[i])
            result = GfAdd(result, term)
        END FOR
        secret[byteIndex] = result
    END FOR
    
    OUTPUT: secret
    END FUNCTION
```

#### 存储格式

Shamir 分片存储在数据库中，每个用户有 5 行记录：

```
user_shamir_shards:
  id (PK)
  user_id (FK)
  shard_index (1-5)
  shard_data (BLOB)  // 129 字节
  created_at
```

### 1.7 流水线编排

#### 加密完整伪代码

```
CLASS FiveLayerEncryptionPipeline:
    // 加密主入口
    FUNCTION encrypt(plaintext: Buffer, masterPassword: string):
        ENC_BEGIN:
            // Layer 1: Argon2id 密钥派生
            layer1Result = Argon2idDerive(masterPassword)
            
            // Layer 2: AES-256-GCM
            layer2Result = AesGcmEncrypt(plaintext, layer1Result.aesKey)
            
            // Layer 3: Serpent-256-CBC
            layer3Result = SerpentCbcEncrypt(layer2Result.ciphertext, layer1Result.serpentKey)
            
            // Layer 4: HMAC-SHA512 签名
            // 签名涵盖所有密文和 IVs 防止篡改
            dataToSign = Buffer.concat([
                layer2Result.iv,
                layer2Result.authTag,
                layer3Result.iv,
                layer3Result.ciphertext
            ])
            hmacSignature = HmacSign(dataToSign, layer1Result.hmacKey)
            
            // Layer 5: Shamir 拆分主密钥
            // 拆分 aesKey + serpentKey + hmacKey = 32+32+64 = 128 字节
            masterSecret = Buffer.concat([
                layer1Result.aesKey,
                layer1Result.serpentKey,
                layer1Result.hmacKey
            ])
            shards = ShamirSplit(masterSecret, N=5, M=3)
            
            // 打包结果
            encryptedPackage = EncryptedDataPackage{
                version: 1,
                salt: layer1Result.salt,
                aesIv: layer2Result.iv,
                aesAuthTag: layer2Result.authTag,
                serpentIv: layer3Result.iv,
                ciphertext: layer3Result.ciphertext,
                hmacSignature: hmacSignature,
                // shards 单独存储到 user_shamir_shards 表
            }
            
            TRANSACTION_COMMIT:
                存储 encryptedPackage
                存储 5 个 shards
                RETURN encryptedPackage
            
        ON ERROR:
            TRANSACTION_ROLLBACK
            THROW
    END FUNCTION
```

#### 解密完整伪代码

```
FUNCTION decrypt(encryptedPackage: EncryptedDataPackage, shards: Fragment[], masterPassword: string):
    DEC_BEGIN:
        // Step 1: 读取盐，Argon2id 派生密钥骨架
        // 注意: 完整密钥需要 Shamir 恢复，这里只获取盐
        // 实际上: 密钥材料是分片的，必须先恢复
        
        // Step 1: 使用存储的盐做初始派生，得到的是结构，但实际密钥需要从分片恢复
        // 盐是公开存储的，不影响安全
            // Layer 1: 使用已有盐派生
            layer1Partial = Argon2idDerive(masterPassword, encryptedPackage.salt)
            
            // 我们需要从分片恢复真正的密钥
            // Step 2: Shamir 组合恢复完整密钥材料
            IF shards.length < 3:
                THROW new Error('Need at least 3 Shamir shards to decrypt')
            END IF
            recoveredSecret = ShamirCombine(shards, 3)
            
            // 分离出各个密钥
            aesKey = recoveredSecret.slice(0, 32)
            serpentKey = recoveredSecret.slice(32, 64)
            hmacKey = recoveredSecret.slice(64, 128)
            
            // Step 3: HMAC 完整性验证 (在解密之前!)
            dataToVerify = Buffer.concat([
                encryptedPackage.aesIv,
                encryptedPackage.aesAuthTag,
                encryptedPackage.serpentIv,
                encryptedPackage.ciphertext
            ])
            hmacValid = HmacVerify(dataToVerify, encryptedPackage.hmacSignature, hmacKey)
            IF NOT hmacValid:
                THROW new IntegrityError('HMAC verification failed: data tampered')
            END IF
            
            // Step 4: 第一层 Serpent 解密
            serpentPlaintext = SerpentCbcDecrypt(
                encryptedPackage.ciphertext,
                serpentKey,
                encryptedPackage.serpentIv
            )
            
            // Step 5: 第二层 AES 解密 (自动验证认证标签)
            plaintext = AesGcmDecrypt(
                serpentPlaintext,
                aesKey,
                encryptedPackage.aesIv,
                encryptedPackage.aesAuthTag
            )
            
            RETURN plaintext
    ON AUTH_ERROR:
        THROW new AuthenticationError('Master password incorrect or data corrupted')
    END FUNCTION
```

#### 错误传播与事务安全

| 层级 | 可能错误 | 处理策略 |
|------|----------|----------|
| Argon2id | 内存分配失败 | 致命错误，回滚整个操作 |
| AES-GCM | 认证标签验证失败 | 认证失败，不泄露信息 |
| Serpent | 填充验证失败 | 完整性错误 |
| HMAC | 验证失败 | 立即拒绝，不继续解密 |
| Shamir | 分片不足 | 恢复失败，需要更多分片 |

**事务原则**: 加密/解密过程中任何一步失败，立即中止，不留下部分状态。

---

## 2. 用户认证流程

### 2.1 类图

```
┌─────────────────────────────────────────────────────────────┐
│                     AuthService                              │
├─────────────────────────────────────────────────────────────┤
│ - jwtSecret: Buffer                                         │
│ - accessExpiry: number (15 min)                             │
│ - refreshExpiry: number (7 days)                           │
├─────────────────────────────────────────────────────────────┤
│ + register(req: RegisterRequest): Promise<AuthResponse>    │
│ + login(req: LoginRequest): Promise<AuthResponse>          │
│ + refreshToken(refreshToken: string): Promise<TokenPair>    │
│ + verifyToken(token: string): Payload|null                 │
│ + setup2fa(userId: string): Promise<TotpSetupResponse>      │
│ + verify2fa(userId: string, code: string): Promise<boolean> │
└─────────────────────────────────────────────────────────────┘
```

### 2.2 用户注册流程

#### 顺序图

```
┌───────┐          ┌────────────┐          ┌──────────┐          ┌──────┐
│ Client│          │ AuthService│          │ Database │          │argon2│
└───┬───┘          └──────┬─────┘          └────┬─────┘          └──┬───┘
    │   注册请求           │                      │                    │
    │────────────────────>│                      │                    │
    │   username, password │                      │                    │
    │                     │ 生成盐(32B)          │                    │
    │                     │───────────────────────────────────────────>hash
    │                     │  Argon2id(memory=19456, t=2)               │
    │                     │<───────────────────────────────────────────result
    │                     │                      │                    │
    │                     │ 插入用户记录         │                    │
    │                     │─────────────────────>│                    │
    │                     │                      │                    │
    │                     │ 生成 access + refresh │                  │
    │                     │ JWT                  │                    │
    │                     │<─────────────────────│                    │
    │   返回 tokens +     │                      │                    │
    │<────────────────────│                      │                    │
    │   userInfo          │                      │                    │
└───┴───┴────────────────┴──────────────────────┴────────────────────┴───────┘
```

#### 伪代码

```
FUNCTION register(username: string, masterPassword: string, email?: string):
    INPUT:
        username: 唯一用户名
        masterPassword: 用户主密码
        email: 可选邮箱（用于恢复）
    
    STEP 1: 验证输入
        IF NOT isValidUsername(username):
            THROW ValidationError('Invalid username format')
        END IF
        IF getPasswordEntropy(masterPassword) < 64:  // 至少 64 bits 熵
            THROW WeakPasswordError('Password too weak, need more entropy')
        END IF
        IF userExists(username):
            THROW ConflictError('Username already exists')
        END IF
    
    STEP 2: 生成盐并计算 Argon2id 哈希
        salt = crypto.randomBytes(32)
        passwordBuffer = Buffer.from(masterPassword, 'utf8')
        passwordHash = argon2.hashRaw(
            passwordBuffer,
            salt,
            { memoryCost: 19456, timeCost: 2, parallelism: 1, hashLength: 32 }
        )
    
    STEP 3: 创建用户记录
        userId = randomUUID()
        user = User{
            id: userId,
            username: username,
            email: email,
            passwordHash: passwordHash,
            passwordSalt: salt,
            twoFactorEnabled: false,
            twoFactorSecret: null,
            createdAt: now(),
            updatedAt: now(),
            deletedAt: null
        }
        saveUser(user)
    
    STEP 4: 为用户生成 5 个 Shamir 分片（初始密钥）
        // 主密钥分片在注册时生成，用于后续加密
        // ...（加密流水线处理）
    
    STEP 5: 签发 JWT
        tokens = generateTokenPair(userId)
    
    OUTPUT:
        return {
            user: { id: userId, username, email, twoFactorEnabled },
            ...tokens
        }
    END FUNCTION
```

### 2.3 用户登录流程

```
FUNCTION login(username: string, masterPassword: string, totpCode?: string):
    INPUT: username, 主密码, 可选 2FA 代码
    
    STEP 1: 查找用户
        user = findUserByUsername(username)
        IF user is null:
            THROW AuthenticationError('Invalid username or password')
        END IF
        IF user.deleted:
            THROW AuthenticationError('Account deleted')
        END IF
    
    STEP 2: 验证主密码
        passwordBuffer = Buffer.from(masterPassword, 'utf8')
        computedHash = argon2.hashRaw(
            passwordBuffer,
            user.passwordSalt,
            { memoryCost: 19456, timeCost: 2, parallelism: 1, hashLength: 32 }
        )
        IF NOT crypto.timingSafeEqual(computedHash, user.passwordHash):
            THROW AuthenticationError('Invalid username or password')
        END IF
    
    STEP 3: 如果启用 2FA，验证 TOTP
        IF user.twoFactorEnabled:
            IF totpCode is null OR totpCode is empty:
                THROW TwoFactorRequiredError('2FA code required')
            END IF
            valid = verifyTotp(user.twoFactorSecret, totpCode)
            IF NOT valid:
                THROW TwoFactorInvalidError('Invalid 2FA code')
            END IF
        END IF
    
    STEP 4: 签发 token
        tokens = generateTokenPair(user.id)
    
    OUTPUT: { user, ...tokens }
    END FUNCTION
```

### 2.4 JWT 令牌设计

| 令牌类型 | 过期时间 | 存储位置 |
|----------|----------|----------|
| Access Token | 15 分钟 | 内存（前端） |
| Refresh Token | 7 天 | HttpOnly Cookie |

#### 伪代码 - 生成令牌对

```
FUNCTION generateTokenPair(userId: string):
    // Access Token
    accessToken = jwt.sign(
        { userId: userId, type: 'access' },
        jwtSecret,
        { expiresIn: '15m' }  // 15 分钟
    )
    
    // Refresh Token
    refreshToken = jwt.sign(
        { userId: userId, type: 'refresh' },
        jwtSecret,
        { expiresIn: '7d' }  // 7 天
    )
    
    RETURN { accessToken, refreshToken }
END FUNCTION
```

#### 伪代码 - 刷新令牌

```
FUNCTION refreshAccessToken(refreshToken: string):
    STEP 1: 验证刷新令牌
    payload = jwt.verify(refreshToken, jwtSecret)
    IF payload is null OR payload.type !== 'refresh':
        THROW InvalidTokenError('Invalid refresh token')
    END IF
    
    STEP 2: 检查用户是否存在
    user = findUserById(payload.userId)
    IF user is null OR user.deleted:
        THROW InvalidTokenError('User not found or deleted')
    END IF
    
    STEP 3: 签发新的访问令牌
    accessToken = jwt.sign(
        { userId: user.id, type: 'access' },
        jwtSecret,
        { expiresIn: '15m' }
    )
    
    RETURN { accessToken }
END FUNCTION
```

### 2.5 2FA 设置流程

#### 伪代码

```
FUNCTION setup2fa(userId: string):
    STEP 1: 查找用户
        user = findUserById(userId)
    
    STEP 2: 生成 TOTP 密钥
        secret = totp.generateSecret({
            name: 'Arcane Password Manager',
            account: user.username
        })
    
    STEP 3: 生成 QR 码 URL
        qrCodeUrl = secret.otpauth_url
    
    STEP 4: 临时存储密钥（未验证前不启用）
        user.twoFactorTempSecret = secret.secret
        saveUser(user)
    
    OUTPUT: {
        secret: secret.secret,  // 给用户手动输入
        qrCodeUrl: qrCodeUrl    // 给应用扫描
    }
    END FUNCTION
```

#### 伪代码 - 验证并启用

```
FUNCTION verifyAndEnable2fa(userId: string, code: string):
    STEP 1: 获取临时密钥
        user = findUserById(userId)
        secret = user.twoFactorTempSecret
        IF secret is null:
            THROW Error('2FA setup not initiated')
        END IF
    
    STEP 2: 验证代码，允许窗口 ±1
        valid = totp.verify({
            token: code,
            secret: secret,
            window: 1  // 允许前一个/后一个时间片
        })
    
    IF NOT valid:
        RETURN { success: false }
    END IF
    
    STEP 3: 启用 2FA
        user.twoFactorEnabled = true
        user.twoFactorSecret = secret
        user.twoFactorTempSecret = null
        saveUser(user)
    
    RETURN { success: true }
END FUNCTION
```

#### 伪代码 - 验证 TOTP

```
FUNCTION verifyTotp(secret: string, code: string, window=1):
    INPUT:
        secret: base32 编码的密钥
        code: 用户输入的 6 位数字
        window: 允许的时间片偏移量
    
    STEP 1: 清理输入
        code = code.replace(/\s/g, '')
    
    STEP 2: 在时间窗口内验证
        STEP current = Math.floor(Date.now() / 1000 / 30)  // 30秒一个片
        
        FOR delta FROM -window TO +window:
            if totp.check(code, secret, { step: 30, epoch: current + delta }):
                return true
            end if
        END FOR
        
        return false
END FUNCTION
```

---

## 3. 密码保险库 CRUD

### 3.1 类图

```
┌─────────────────────────────────────────────────────────────┐
│                     VaultService                             │
├─────────────────────────────────────────────────────────────┤
│ + create(item: NewVaultItem, userId): Promise<VaultItem>    │
│ + getById(id: string, userId): Promise<VaultItem>           │
│ + update(id: string, updates: UpdateVaultItem, userId):     │
│        Promise<VaultItem>                                   │
│ + delete(id: string, userId): Promise<void>                 │
│ + list(params: ListParams): Promise<ListResult>             │
│ + search(query: string): Promise<VaultItem[]>               │
└─────────────────────────────────────────────────────────────┘
```

### 3.2 创建密码项

#### 顺序图

```
┌───────┐     ┌──────────────┐     ┌──────────┐     ┌───────────────┐
│ Client│     │ VaultService │     │ Database │     │ Encryption    │
└───┬───┘     └──────┬────────┘     └────┬─────┘     └───────┬───────┘
    │ 创建请求        │                    │                   │
    │───────────────>│                    │                   │
    │ title,username, │                    │                   │
    │ password,url... │                    │                   │
    │                │ 验证输入            │                   │
    │                │ 检查必填字段        │                   │
    │                │───────┐            │                   │
    │                │       │ 失败       │                   │
    │                │<──────┘            │                   │
    │<───────────────┤ 错误              │                   │
    │                │                    │                   │
    │                │ 构造明文          │                   │
    │                │ ┌──────────────┐  │                   │
    │                │ │{title,        │  │                   │
    │                │ │ username,     │  │                   │
    │                │ │ password,     │  │                   │
    │                │ │ url, notes,   │  │                   │
    │                │ │ tags}         │  │                   │
    │                │ └──────────────┘  │                   │
    │                │  JSON.stringify   │                   │
    │                │                    │                   │
    │                │ 5层加密           │                   │
    │                │───────────────────────────────────────>encrypt
    │                │<───────────────────────────────────────encrypted
    │                │                    │                   │
    │                │ 插入记录          │                   │
    │                │──────────────────>│                   │
    │                │                    │                   │
    │                │ 返回结果          │                   │
    │<───────────────┤                   │                   │
└───┴───┴───────────┴───────────────────┴───────────────────┴───────────┘
```

#### 伪代码

```
FUNCTION create(newItem: NewVaultItem, userId: string):
    INPUT:
        newItem: {
            title: string
            username: string
            password: string
            url?: string
            notes?: string
            tags: string[]
        }
        userId: 当前用户ID
    
    STEP 1: 验证输入
        validateRequired(newItem.title, 'Title is required')
        validateRequired(newItem.password, 'Password is required')
        validateLength(newItem.title, 1, 200)
        validateLength(newItem.password, 1, 1000)
        validateTags(newItem.tags)
        IF validation failed:
            THROW ValidationError(errors)
        END IF
    
    STEP 2: 获取用户主密钥信息（从分片）
        user = getUserById(userId)
        shards = getShamirShards(userId)
    
    STEP 3: 构造明文 JSON
        plaintextObj = {
            title: newItem.title,
            username: newItem.username || '',
            password: newItem.password,
            url: newItem.url || '',
            notes: newItem.notes || '',
            tags: newItem.tags || [],
            createdAt: nowISO(),
            updatedAt: nowISO()
        }
        plaintextBuffer = Buffer.from(JSON.stringify(plaintextObj), 'utf8')
    
    STEP 4: 5层加密
        encrypted = encryptionPipeline.encrypt(
            plaintextBuffer,
            user.masterPassword  // 实际上使用从分片恢复的密钥
        )
    
    STEP 5: 保存到数据库
        vaultItem = VaultItem{
            id: randomUUID(),
            userId: userId,
            encryptedData: encrypted.ciphertext,
            salt: encrypted.salt,
            aesIv: encrypted.aesIv,
            aesAuthTag: encrypted.aesAuthTag,
            serpentIv: encrypted.serpentIv,
            hmacSignature: encrypted.hmacSignature,
            titlePreview: hashTitleForSearch(newItem.title),  // 盲搜索用
            tags: newItem.tags,  // 标签不加密，可筛选
            createdAt: now(),
            updatedAt: now(),
            deletedAt: null  // 软删除
        }
        insertVaultItem(vaultItem)
    
    STEP 6: 返回结果（不包含加密数据，只返回元数据）
        RETURN mapToPublic(vaultItem, plaintextObj)
    END FUNCTION
```

### 3.3 读取密码项

```
FUNCTION getById(itemId: string, userId: string, masterPassword: string):
    STEP 1: 从数据库获取
        item = findVaultItemById(itemId)
        IF item is null OR item.userId !== userId:
            THROW NotFoundError('Item not found')
        END IF
        IF item.deleted:
            THROW NotFoundError('Item deleted')
        END IF
    
    STEP 2: 获取 Shamir 分片
        shards = getShamirShards(userId)
    
    STEP 3: 组装加密包
        encryptedPackage = EncryptedDataPackage{
            ciphertext: item.encryptedData,
            salt: item.salt,
            aesIv: item.aesIv,
            aesAuthTag: item.aesAuthTag,
            serpentIv: item.serpentIv,
            hmacSignature: item.hmacSignature
        }
    
    STEP 4: 5层解密
        plaintextBuffer = encryptionPipeline.decrypt(
            encryptedPackage,
            shards,
            masterPassword
        )
    
    STEP 5: 解析 JSON
        plaintextObj = JSON.parse(plaintextBuffer.toString('utf8'))
    
    OUTPUT:
        return {
            ...publicMetadata(item),
            ...plaintextObj
        }
    END FUNCTION
```

### 3.4 更新密码项

```
FUNCTION update(itemId: string, updates: UpdateVaultItem, userId: string, masterPassword: string):
    STEP 1: 获取原有记录
        oldItem = findVaultItemById(itemId)
        IF oldItem is null OR oldItem.userId !== userId:
            THROW NotFoundError('Item not found')
        END IF
    
    STEP 2: 解密原有内容（验证密码正确）
        // 完整解密得到旧数据，然后合并更新
        // 必须验证主密码正确才能更新
        
        // ... 解密过程同 read ...
        oldPlaintext = decrypt oldItem
        merged = { ...oldPlaintext, ...updates, updatedAt: nowISO() }
    
    STEP 3: 验证更新后的输入
        validateInput(merged)
    
    STEP 4: 重新加密整个数据
        plaintextBuffer = Buffer.from(JSON.stringify(merged), 'utf8')
        encrypted = encryptionPipeline.encrypt(plaintextBuffer, masterPassword)
    
    STEP 5: 更新数据库记录
        oldItem.encryptedData = encrypted.ciphertext
        oldItem.salt = encrypted.salt
        oldItem.aesIv = encrypted.aesIv
        oldItem.aesAuthTag = encrypted.aesAuthTag
        oldItem.serpentIv = encrypted.serpentIv
        oldItem.hmacSignature = encrypted.hmacSignature
        oldItem.titlePreview = hashTitleForSearch(merged.title)
        oldItem.tags = merged.tags
        oldItem.updatedAt = now()
        updateVaultItem(oldItem)
    
    RETURN { ...publicMetadata(oldItem), ...merged }
END FUNCTION
```

### 3.5 删除密码项

```
FUNCTION delete(itemId: string, userId: string):
    STEP 1: 查找项目
        item = findVaultItemById(itemId)
        IF item is null OR item.userId !== userId:
            THROW NotFoundError('Item not found')
        END IF
    
    STEP 2: 软删除（标记 tombstone）
        item.deletedAt = now()
        updateVaultItem(item)
    
    // 物理删除由后台定时任务处理（可选）
    
    RETURN void
END FUNCTION
```

### 3.6 列表分页搜索

```
FUNCTION list(params: ListQueryParams, userId: string):
    INPUT:
        params: {
            page: number (default 1)
            pageSize: number (default 20, max 100)
            tag?: string  // 按标签筛选
            search?: string  // 搜索关键词
            sortBy?: 'createdAt' | 'updatedAt' | 'title'
            sortOrder?: 'asc' | 'desc'
        }
    
    STEP 1: 构建查询
        query = baseQuery
            .where('userId = ?', userId)
            .where('deletedAt IS NULL')
    
    STEP 2: 按标签筛选
        IF params.tag:
            query = query.where('tags LIKE ?', `%${params.tag}%`)
        END IF
    
    STEP 3: 搜索（盲搜索使用哈希前缀匹配）
        IF params.search AND params.search.trim():
            // 使用预先计算的盲搜索哈希支持关键词搜索
            // 实际实现用部分哈希匹配
            prefixes = generateSearchPrefixes(params.search)
            for each prefix in prefixes:
                query = query.orWhere('titleSearchHash LIKE ?', `${prefix}%`)
            END FOR
        END IF
    
    STEP 4: 排序
        sortColumn = mapSortColumn(params.sortBy)
        query = query.orderBy(sortColumn, params.sortOrder)
    
    STEP 5: 分页
        offset = (params.page - 1) * params.pageSize
        query = query.limit(params.pageSize).offset(offset)
    
    STEP 6: 执行查询
        items = query.execute()
        total = countTotal(query)
        totalPages = ceil(total / params.pageSize)
    
    OUTPUT: {
        items: items.map(item => publicMetadata(item)),  // 不包含解密数据
        pagination: { page, pageSize, total, totalPages }
    }
END FUNCTION
```

---

## 4. 密码生成器

### 4.1 字符集定义

```typescript
// 字符集定义
const CHAR_SETS = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()_+-=[]{}|;:,.<>?`~'
}

// Symbol 子集（更安全的，避免歧义字符）
const SAFE_SYMBOLS = '!@#$%^&*()_+-='
```

### 4.2 CSPRNG 密码生成伪代码

```
FUNCTION generatePassword(options: GeneratorOptions):
    INPUT:
        options: {
            length: number (8-128)
            includeLowercase: boolean
            includeUppercase: boolean
            includeDigits: boolean
            includeSymbols: boolean
            useSafeSymbolsOnly: boolean
            avoidAmbiguous: boolean  // 避免类似字符: 0O1lI
        }
    
    STEP 1: 参数验证
        IF options.length < 8 OR options.length > 128:
            THROW ValidationError('Password length must be between 8 and 128')
        END IF
        selectedCount = [
            options.includeLowercase,
            options.includeUppercase,
            options.includeDigits,
            options.includeSymbols
        ].filter(Boolean).length
        IF selectedCount === 0:
            THROW ValidationError('At least one character set must be selected')
        END IF
    
    STEP 2: 构建字符池
        let pool = ''
        let required: string[] = []
        
        IF options.includeLowercase:
            let chars = CHAR_SETS.lowercase
            IF options.avoidAmbiguous:
                chars = chars.replace(/[0O1lI]/g, '')
            END IF
            pool += chars
            required.push(chars[getRandomInt(0, chars.length - 1)])
        END IF
        
        IF options.includeUppercase:
            let chars = CHAR_SETS.uppercase
            IF options.avoidAmbiguous:
                chars = chars.replace(/[0O1lI]/g, '')
            END IF
            pool += chars
            required.push(chars[getRandomInt(0, chars.length - 1)])
        END IF
        
        IF options.includeDigits:
            let chars = CHAR_SETS.digits
            IF options.avoidAmbiguous:
                chars = chars.replace(/[01]/g, '')
            END IF
            pool += chars
            required.push(chars[getRandomInt(0, chars.length - 1)])
        END IF
        
        IF options.includeSymbols:
            let chars = options.useSafeSymbolsOnly ? SAFE_SYMBOLS : CHAR_SETS.symbols
            pool += chars
            required.push(chars[getRandomInt(0, chars.length - 1)])
        END IF
    
    STEP 3: 生成剩余字符 (使用 CSPRNG)
        remainingLength = options.length - required.length
        passwordChars = [...required]
        
        FOR i FROM 1 TO remainingLength:
            // 生成随机索引
            randomBytes = crypto.randomBytes(4)
            randomValue = randomBytes.readUInt32BE(0)
            index = randomValue % pool.length
            passwordChars.push(pool[index])
        END FOR
    
    STEP 4: Fisher-Yates 洗牌打乱顺序
        FOR i FROM passwordChars.length - 1 DOWN TO 1:
            randomBytes = crypto.randomBytes(4)
            j = randomBytes.readUInt32BE(0) % (i + 1)
            [passwordChars[i], passwordChars[j]] = [passwordChars[j], passwordChars[i]]
        END FOR
    
    STEP 5: 拼接密码
        password = passwordChars.join('')
    
    STEP 6: 计算强度和熵
        strength = calculateStrength(password, options)
    
    OUTPUT: {
        password: password,
        entropyBits: strength.entropyBits,
        score: strength.score  // 0-4
    }
END FUNCTION
```

### 4.3 熵计算 (zxcvbn-style)

```
FUNCTION calculateEntropy(password: string, options):
    // 计算每个字符的熵
    charsetSize = 0
    IF options.includeLowercase: charsetSize += 26
    IF options.includeUppercase: charsetSize += 26
    IF options.includeDigits: charsetSize += 10
    IF options.includeSymbols: charsetSize += (options.useSafeSymbolsOnly ? 12 : 29)
    
    // 每个字符熵 = log2(字符集大小)
    entropyPerChar = log2(charsetSize)
    totalEntropy = password.length * entropyPerChar
    
    RETURN totalEntropy
END FUNCTION

FUNCTION calculateScore(entropyBits: number):
    // 0-4 分数: 0=非常弱, 4=非常强
    IF entropyBits < 28: return 0
    ELSE IF entropyBits < 36: return 1
    ELSE IF entropyBits < 60: return 2
    ELSE IF entropyBits < 80: return 3
    ELSE: return 4
END FUNCTION

FUNCTION calculateStrength(password: string, options):
    entropyBits = calculateEntropy(password, options)
    score = calculateScore(entropyBits)
    
    crackTimeSeconds = estimateCrackTime(entropyBits)
    crackTimeDisplay = formatCrackTime(crackTimeSeconds)
    
    RETURN {
        entropyBits,
        score,
        crackTimeSeconds,
        crackTimeDisplay
    }
END FUNCTION
```

### 4.4 强度分级

| 熵 (bits) | 分数 | 强度等级 | 说明 |
|-----------|------|----------|------|
| < 28 | 0 | 非常弱 | 几秒内可破解 |
| 28-35 | 1 | 弱 | 几小时可破解 |
| 36-59 | 2 | 中等 | 数天到数年 |
| 60-79 | 3 | 强 | 数百年 |
| ≥ 80 | 4 | 非常强 | 亿年级别 |

---

## 5. 导出/导入

### 5.1 导出流程

```
FUNCTION exportVault(userId: string, exportPassword: string, format: 'json' | 'csv'):
    INPUT:
        userId: 用户ID
        exportPassword: 导出加密密码
        format: 输出格式
    
    STEP 1: 获取用户所有未删除项目
        items = getAllVaultItems(userId).filter(item => !item.deleted)
    
    STEP 2: 解密所有项目，获取明文
        // 每个项目需要使用主密码解密
        // 用户必须在导出时输入主密码
        decryptedItems = []
        FOR each item in items:
            decrypted = decryptItem(item, masterPassword)
            decryptedItems.push(decrypted)
        END FOR
    
    STEP 3: 根据格式打包
        IF format === 'json':
            exportData = JSON.stringify({
                version: 1,
                exportedAt: nowISO(),
                items: decryptedItems
            }, null, 2)
        ELSE IF format === 'csv':
            exportData = convertToCsv(decryptedItems)
        END IF
    
    STEP 4: 使用导出密码重新加密整个导出文件
        // 使用简化的 3 层加密（Argon2 + AES-GCM）
        exportResult = simpleEncrypt(
            Buffer.from(exportData, 'utf8'),
            exportPassword
        )
    
    STEP 5: 返回可下载内容
        // 前端触发下载
        RETURN {
            encryptedData: exportResult,
            contentType: format === 'json' ? 'application/json' : 'text/csv'
        }
END FUNCTION

// 简化加密用于导出文件
FUNCTION simpleEncrypt(data: Buffer, password: string):
    // Argon2id 派生密钥
    salt = crypto.randomBytes(16)
    derived = argon2.hashRaw(password, salt, { memory: 19456, t: 2, output: 32 })
    // AES-GCM 加密
    iv = crypto.randomBytes(12)
    cipher = createCipheriv('aes-256-gcm', derived, iv)
    ciphertext = Buffer.concat([cipher.update(data), cipher.final()])
    tag = cipher.getAuthTag()
    
    RETURN {
        version: 1,
        salt: salt.toString('base64'),
        iv: iv.toString('base64'),
        tag: tag.toString('base64'),
        data: ciphertext.toString('base64')
    }
END FUNCTION
```

### 5.2 导入流程

```
FUNCTION importVault(
    userId: string,
    fileContent: Buffer,
    importPassword: string,
    masterPassword: string
):
    STEP 1: 解析文件
        // 尝试解析加密 JSON 格式
        TRY
            parsed = JSON.parse(fileContent.toString('utf8'))
        CATCH
            // 尝试解析未加密 CSV
            IF isCsv(fileContent):
                parsed = parseCsv(fileContent)
            ELSE
                THROW ParseError('Cannot parse import file')
            END IF
        END TRY
    
    STEP 2: 如果是加密格式，解密
        IF parsed.encrypted:
            TRY
                // 简单解密
                decrypted = simpleDecrypt(parsed, importPassword)
                importData = JSON.parse(decrypted.toString('utf8'))
            CATCH
                THROW DecryptionError('Incorrect export password or corrupted file')
            END TRY
        ELSE
            importData = parsed
        END IF
    
    STEP 3: 验证导入数据结构
        IF not importData.items OR not Array.isArray(importData.items):
            THROW ValidationError('Invalid import format: missing items array')
        END IF
    
    STEP 4: 批量加密插入
        inserted = []
        skipped = []
        
        BEGIN TRANSACTION
            FOR each item in importData.items:
                TRY
                    validated = validateImportItem(item)
                    encrypted = createVaultItem(validated, userId, masterPassword)
                    inserted.push(encrypted)
                CATCH validationError:
                    skipped.push({ item, error: validationError.message })
                END CATCH
            END FOR
        COMMIT
    
    STEP 5: 返回导入结果统计
        RETURN {
            insertedCount: inserted.length,
            skippedCount: skipped.length,
            skipped: skipped
        }
END FUNCTION
```

---

## 6. 数据结构定义

### 6.1 用户表 (users)

```typescript
interface User {
  id: string;           // UUID, 主键
  username: string;     // 唯一用户名
  email: string | null; // 可选邮箱
  passwordHash: Buffer; // Argon2id 哈希 (32 字节)
  passwordSalt: Buffer; // Argon2id 盐 (32 字节)
  twoFactorEnabled: boolean;
  twoFactorSecret: string | null;  // Base32 TOTP 密钥
  twoFactorTempSecret: string | null; // 验证前临时存储
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;  // 软删除
}
```

### 6.2 密码保险库表 (vault_items)

```typescript
interface VaultItem {
  id: string;                 // UUID, 主键
  userId: string;             // 外键 -> users.id
  // 加密后的字段
  encryptedData: Buffer;      // 最终密文 (Serpent输出)
  salt: Buffer;               // Argon2id 盐 (32 字节)
  aesIv: Buffer;              // AES IV (12 字节)
  aesAuthTag: Buffer;         // AES 认证标签 (16 字节)
  serpentIv: Buffer;          // Serpent IV (16 字节)
  hmacSignature: Buffer;      // HMAC-SHA512 签名 (64 字节)
  // 索引/搜索用元数据（不敏感）
  titleSearchHash: string | null;  // 盲搜索哈希
  tags: string[];             // 标签数组（不加密，可筛选）
  // 时间戳
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;     // 软删除 tombstone
}
```

### 6.3 Shamir 分片区 (user_shamir_shards)

```typescript
interface UserShamirShard {
  id: string;         // UUID
  userId: string;     // 外键 -> users.id
  shardIndex: number; // 1-5
  shardData: Buffer;  // 分片数据 (129 字节)
  createdAt: Date;
}
```

每个用户存储 5 行，总共 5 × 129 = 645 字节。

### 6.4 加密数据包结构

```typescript
interface EncryptedDataPackage {
  version: number;     // 格式版本，当前 1
  salt: Buffer;        // 32 bytes
  aesIv: Buffer;       // 12 bytes
  aesAuthTag: Buffer;  // 16 bytes
  serpentIv: Buffer;   // 16 bytes
  ciphertext: Buffer;  // 密文
  hmacSignature: Buffer; // 64 bytes
}
```

总固定开销: 32 + 12 + 16 + 16 + 64 = 140 字节每个项目。

### 6.5 API 请求响应类型

```typescript
// 注册请求
interface RegisterRequest {
  username: string;
  password: string;
  email?: string;
}

// 登录请求
interface LoginRequest {
  username: string;
  password: string;
  totpCode?: string;
}

// 认证响应
interface AuthResponse {
  user: {
    id: string;
    username: string;
    email: string | null;
    twoFactorEnabled: boolean;
  };
  accessToken: string;
  refreshToken: string;
}

// 创建密码项请求
interface CreateVaultItemRequest {
  title: string;
  username: string;
  password: string;
  url?: string;
  notes?: string;
  tags: string[];
}

// 列表查询参数
interface ListVaultParams {
  page?: number;
  pageSize?: number;
  tag?: string;
  search?: string;
  sortBy?: 'createdAt' | 'updatedAt' | 'title';
  sortOrder?: 'asc' | 'desc';
}

// 密码生成选项
interface GeneratePasswordOptions {
  length: number;
  includeLowercase: boolean;
  includeUppercase: boolean;
  includeDigits: boolean;
  includeSymbols: boolean;
  useSafeSymbolsOnly: boolean;
  avoidAmbiguous: boolean;
}
```

---

## 7. 错误处理

### 7.1 错误分类

| 错误类型 | HTTP 状态码 | 说明 |
|----------|-------------|------|
| ValidationError | 400 | 输入验证失败 |
| AuthenticationError | 401 | 认证失败（用户名/密码错） |
| TwoFactorRequiredError | 401 | 需要 2FA 代码 |
| TwoFactorInvalidError | 401 | 2FA 代码错误 |
| InvalidTokenError | 401 | JWT 无效 |
| ForbiddenError | 403 | 无权限访问该资源 |
| NotFoundError | 404 | 资源不存在 |
| ConflictError | 409 | 资源冲突（用户名已存在）|
| IntegrityError | 422 | 数据完整性校验失败 |
| WeakPasswordError | 422 | 密码强度不足 |
| InternalError | 500 | 服务器内部错误 |

### 7.2 错误响应格式

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input data",
    "details": [
      { "field": "title", "message": "Title is required" }
    ]
  },
  "requestId": "uuid"
}
```

### 7.3 加密模块错误处理策略

| 错误场景 | 抛出异常 | 是否泄露信息 |
|----------|----------|--------------|
| 主密码错误 | `AuthenticationError` | 不泄露具体哪个层级错 |
| HMAC 验证失败 | `IntegrityError` | 数据被篡改，立即中止 |
| AES 认证标签失败 | `AuthenticationError` | 密钥错或篡改 |
| Serpent 填充错误 | `IntegrityError` | 数据损坏 |
| Shamir 分片不足 | `Error('Need at least 3 fragments')` | 清晰提示 |
| Argon2 内存分配失败 | `InternalError` | 系统资源不足 |

### 7.4 安全注意事项

1. **恒定时间比较**: 所有哈希比较使用 `crypto.timingSafeEqual`，防止时序攻击
2. **零知识架构**: 服务端不知道用户主密码，也不能解密用户保险库
3. **尽早失败**: 完整性验证（HMAC）在解密之前进行，失败立即拒绝
4. **安全随机源**: 所有随机数使用 `crypto.randomBytes` (CSPRNG)
5. **不记录日志**: 任何情况下不记录明文密码、密钥、明文保险库内容到日志
6. **内存清理**: 敏感数据使用后尽早从内存释放

---

## 8. 类图总览

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         Arcane 顶层模块                                   │
└─────────────────────────────────────────────────────────────────────────┘
          │
          ├─────────────────┬─────────────────┬─────────────────┬──────────────
          ▼                 ▼                 ▼                 ▼
┌───────────────┐   ┌───────────────┐   ┌───────────────┐   ┌───────────────┐
│  AuthService  │   │  VaultService │   │  Encryption   │   │ ExportImport  │
├───────────────┤   ├───────────────┤   ├───────────────┤   ├───────────────┤
│ register      │   │ create        │   │ FiveLayerPipeline  │ exportVault  │
│ login         │   │ getById       │   │ encrypt        │   │ importVault  │
│ refreshToken  │   │ update        │   │ decrypt        │   │             │
│ setup2fa      │   │ delete        │   │               │   │             │
│ verify2fa     │   │ list/search   │   │               │   │             │
└───────────────┘   └───────────────┘   └───────────────┘   └───────────────┘
                              │                  │
                              ▼                  ▼
            ┌─────────────────────────────────────────────┐
            │                加密子模块                    │
            │                                             │
            │  ┌────────────┐ ┌────────────┐ ┌──────────┐ │
            │  │ Argon2id   │ │ AES-256-GCM│ │  Serpent │ │
            │  │ KDF        │ │ encrypt/dec│ │ encrypt/dec│ │
            │  └────────────┘ └────────────┘ └──────────┘ │
            │  ┌────────────┐ ┌────────────┐              │
            │  │ HMAC-SHA512│ │ Shamir     │              │
            │  │ sign/verify│ │ split/combine            │
            │  └────────────┘ └────────────┘              │
            └─────────────────────────────────────────────┘
```

---

**文档结束**
